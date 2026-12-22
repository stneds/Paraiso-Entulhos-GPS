"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Caixa, Situacao } from "@/lib/types";
import { SITUACOES } from "@/lib/types";
import { ehLocacao, formatarDataHora, hoje, linkMapa, normalizar, somarDias } from "@/lib/utils";
import { Modal, btn, campo, useUI } from "./ui";

export type ModoForm = "novo" | "editar" | "nova-locacao";

interface GpsPonto {
  lat: number;
  lng: number;
  precisao: number;
  em: string;
}

const PRAZO_PADRAO_DIAS = 7;

export function CaixaForm({ modo, caixa, onFechar }: { modo: ModoForm; caixa?: Caixa; onFechar: () => void }) {
  const { caixas, salvarCaixa, excluirCaixa, perfil } = useStore();
  const { aviso, confirmar } = useUI();
  const novaLocacao = modo === "nova-locacao";
  const recolherAntes = novaLocacao && !!caixa && ["LOCADO", "RECOLHER"].includes(caixa.situacao);

  const [f, setF] = useState(() => ({
    codigo: caixa?.codigo ?? "",
    situacao: (novaLocacao ? "LOCADO" : (caixa?.situacao ?? "DISPONÍVEL")) as Situacao,
    entrega: novaLocacao ? hoje() : (caixa?.entrega ?? ""),
    prazo: novaLocacao ? somarDias(hoje(), PRAZO_PADRAO_DIAS) : (caixa?.prazo ?? ""),
    cliente: novaLocacao ? "" : (caixa?.cliente ?? ""),
    endereco: novaLocacao ? "" : (caixa?.endereco ?? ""),
    data_pagamento: novaLocacao ? "" : (caixa?.data_pagamento ?? ""),
    valor: novaLocacao || caixa?.valor == null ? "" : String(caixa.valor),
    obs: novaLocacao ? "" : (caixa?.obs ?? ""),
  }));
  const [gps, setGps] = useState<GpsPonto | null>(() =>
    !novaLocacao && caixa?.gps_lat != null && caixa.gps_lng != null
      ? { lat: caixa.gps_lat, lng: caixa.gps_lng, precisao: caixa.gps_precisao ?? 0, em: caixa.gps_em ?? "" }
      : null,
  );
  const [gpsAlterado, setGpsAlterado] = useState(novaLocacao);
  const [gpsStatus, setGpsStatus] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  function capturarGps() {
    if (!navigator.geolocation) {
      setGpsStatus("GPS indisponível neste navegador.");
      return;
    }
    setGpsStatus("Buscando localização… fique ao lado da caixa.");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGps({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy, em: new Date(p.timestamp).toISOString() });
        setGpsAlterado(true);
        setGpsStatus("");
      },
      () => setGpsStatus("Não foi possível obter o GPS. Verifique a permissão de localização e tente novamente."),
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 },
    );
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const codigo = f.codigo.trim();
    const n = (s: string) => (s.trim() === "" ? null : s.trim());
    try {
      if (!codigo) throw new Error("Informe a identificação da caixa.");
      if (caixas.some((c) => c.id !== caixa?.id && normalizar(c.codigo.trim()) === normalizar(codigo))) throw new Error("Já existe uma caixa com essa identificação.");
      if (f.entrega && f.prazo && f.prazo < f.entrega) throw new Error("O prazo não pode ser anterior à entrega.");
      if (f.valor && (isNaN(Number(f.valor)) || Number(f.valor) < 0)) throw new Error("Valor inválido.");

      const campos = {
        codigo,
        situacao: f.situacao,
        entrega: n(f.entrega),
        prazo: n(f.prazo),
        cliente: n(f.cliente),
        endereco: n(f.endereco),
        data_pagamento: n(f.data_pagamento),
        valor: f.valor === "" ? null : Number(f.valor),
        obs: n(f.obs),
      };
      let arquivarAnterior = false;
      let ponto = gps;

      if (novaLocacao) {
        if (!["LOCADO", "RECOLHER"].includes(campos.situacao) || !campos.cliente || !campos.entrega)
          throw new Error("Informe cliente, data de entrega e situação da nova locação.");
        arquivarAnterior = true;
      } else if (caixa && ["RECOLHIDA", "DISPONÍVEL"].includes(caixa.situacao) && ["LOCADO", "RECOLHER"].includes(campos.situacao)) {
        throw new Error("Use o botão “Nova locação” para preservar o histórico da caixa.");
      } else if (caixa && ehLocacao(caixa) && campos.situacao === "DISPONÍVEL") {
        if (!(await confirmar("Confirmar que a locação foi encerrada e a caixa está disponível? A locação atual vai para o arquivo dos relatórios.", { confirmar: "Encerrar" })))
          return;
        arquivarAnterior = true;
        Object.assign(campos, { cliente: null, endereco: null, entrega: null, prazo: null, data_pagamento: null, valor: null, obs: null });
        ponto = null;
      }

      // Se mudou cliente, endereço ou entrega sem gravar novo ponto, o GPS antigo é limpo.
      if (!gpsAlterado && caixa && ponto && (["cliente", "endereco", "entrega"] as const).some((k) => (caixa[k] ?? null) !== (campos[k] ?? null))) ponto = null;

      setSalvando(true);
      await salvarCaixa(
        modo === "novo" ? null : caixa!.id,
        {
          ...campos,
          gps_lat: ponto?.lat ?? null,
          gps_lng: ponto?.lng ?? null,
          gps_precisao: ponto?.precisao ?? null,
          gps_em: ponto?.em || null,
        },
        { arquivarAnterior },
      );
      aviso(
        (recolherAntes ? `${caixa?.codigo} recolhida e nova locação lançada. ` : "Caixa salva. ") +
          (navigator.onLine ? "" : "Salvo no celular; será enviado ao voltar a internet."),
      );
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!caixa || !(await confirmar(`Excluir definitivamente a ${caixa.codigo}? Esta ação não pode ser desfeita.`, { confirmar: "Excluir", perigo: true }))) return;
    try {
      await excluirCaixa(caixa.id);
      aviso("Caixa excluída.");
      onFechar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  const titulo = recolherAntes
    ? `Recolher e nova locação · ${caixa?.codigo}`
    : novaLocacao
      ? `Nova locação · ${caixa?.codigo}`
      : modo === "editar"
        ? `Editar ${caixa?.codigo}`
        : "Cadastrar caixa";

  return (
    <Modal aberto titulo={titulo} onFechar={onFechar}>
      <form onSubmit={salvar} className="grid grid-cols-2 gap-3">
        {recolherAntes && (
          <div className="col-span-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <div className="font-bold">A locação atual será recolhida agora</div>
            <div className="mt-0.5">
              {caixa?.cliente} · {caixa?.endereco || "sem endereço"}
            </div>
            <div className="mt-1 text-xs">Ela vai para o histórico/relatórios com a data de hoje. Abaixo, preencha o novo cliente.</div>
          </div>
        )}
        {novaLocacao && <div className="col-span-2 -mb-1 text-xs font-bold uppercase tracking-wide text-mata-700">Novo cliente</div>}
        <Campo rotulo="Identificação">
          <input className={campo} value={f.codigo} onChange={set("codigo")} required maxLength={70} readOnly={novaLocacao} placeholder="caixa 106" />
        </Campo>
        <Campo rotulo="Situação">
          <select className={campo} value={f.situacao} onChange={set("situacao")}>
            {SITUACOES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Data de entrega">
          <input className={campo} type="date" value={f.entrega} onChange={set("entrega")} required={novaLocacao} />
        </Campo>
        <Campo rotulo="Prazo final">
          <input className={campo} type="date" value={f.prazo} onChange={set("prazo")} min={f.entrega || undefined} />
          {f.entrega && (
            <button type="button" className="mt-1 text-left text-xs font-semibold text-mata-700" onClick={() => setF((x) => ({ ...x, prazo: somarDias(x.entrega, PRAZO_PADRAO_DIAS) }))}>
              Entrega + {PRAZO_PADRAO_DIAS} dias
            </button>
          )}
        </Campo>
        <Campo rotulo="Cliente" cheio>
          <input className={campo} value={f.cliente} onChange={set("cliente")} required={novaLocacao} autoCapitalize="characters" />
        </Campo>
        <Campo rotulo="Endereço" cheio>
          <input className={campo} value={f.endereco} onChange={set("endereco")} autoCapitalize="characters" />
        </Campo>

        <div className="col-span-2 rounded-2xl border border-mata-100 bg-mata-50/60 p-3">
          <div className="text-sm font-bold text-mata-900">GPS da entrega</div>
          {gps ? (
            <div className="mt-1 space-y-0.5 text-xs text-stone-600">
              <div>
                📍 {gps.lat.toFixed(6)}, {gps.lng.toFixed(6)} · precisão ±{Math.round(gps.precisao)} m
              </div>
              {gps.em && <div>Registrado em {formatarDataHora(gps.em)}</div>}
              <a className="font-semibold text-mata-700 underline" href={linkMapa(gps.lat, gps.lng)} target="_blank" rel="noopener noreferrer">
                Abrir no mapa
              </a>
            </div>
          ) : (
            <p className="mt-1 text-xs text-stone-500">Sem localização gravada.</p>
          )}
          {gpsStatus && <p className="mt-1 text-xs text-amber-800">{gpsStatus}</p>}
          <div className="mt-2 flex gap-2">
            <button type="button" className={`${btn.secundario} flex-1 bg-white py-2`} onClick={capturarGps}>
              📍 Gravar GPS atual
            </button>
            {gps && (
              <button
                type="button"
                className={`${btn.secundario} bg-white py-2`}
                onClick={() => {
                  setGps(null);
                  setGpsAlterado(true);
                }}
              >
                Limpar
              </button>
            )}
          </div>
          <p className="mt-2 text-[11px] text-stone-500">Use somente junto à caixa. É um ponto fixo, não rastreamento em tempo real.</p>
        </div>

        <Campo rotulo="Data de pagamento">
          <input className={campo} type="date" value={f.data_pagamento} onChange={set("data_pagamento")} />
        </Campo>
        <Campo rotulo="Valor (R$)">
          <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" value={f.valor} onChange={set("valor")} />
        </Campo>
        <Campo rotulo="Observações" cheio>
          <textarea className={`${campo} min-h-20`} value={f.obs} onChange={set("obs")} />
        </Campo>

        {erro && <p className="col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

        <div className="col-span-2 mt-1 flex flex-wrap gap-2">
          {modo === "editar" && perfil?.papel === "admin" && (
            <button type="button" className={btn.perigo} onClick={excluir}>
              Excluir
            </button>
          )}
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
            Cancelar
          </button>
          <button className={`${btn.primario} flex-1 sm:flex-none`} disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Campo({ rotulo, cheio, children }: { rotulo: string; cheio?: boolean; children: React.ReactNode }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900 ${cheio ? "col-span-2" : "col-span-2 sm:col-span-1"}`}>
      {rotulo}
      {children}
    </label>
  );
}
