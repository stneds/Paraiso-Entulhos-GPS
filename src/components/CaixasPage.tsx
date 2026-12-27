"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Caixa } from "@/lib/types";
import { SITUACOES } from "@/lib/types";
import { alerta, diasAtePrazo, dinheiro, financeiroLocacao, formatarData, linkMapa, naRua, normalizar } from "@/lib/utils";
import { Cabecalho, Tag, Vazio, btn, useUI } from "./ui";
import { JanelaCaixa, type AberturaCaixa } from "./CaixaForm";
import { CampoBusca, useSugestoesBusca } from "./Combobox";

const FILTROS_CAIXAS = ["TODOS", ...SITUACOES, "VENCIDO", "VENCE HOJE", "SEM PRAZO", "NO PRAZO"];
const FILTROS_RECOLHER = ["TODOS", "RECOLHER", "VENCIDO", "VENCE HOJE", "SEM PRAZO"];

export function CaixasPage({ modo, filtroInicial }: { modo: "caixas" | "recolher"; filtroInicial: string }) {
  const { caixas } = useStore();
  const sugestoes = useSugestoesBusca();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState(filtroInicial);
  const [janela, setJanela] = useState<AberturaCaixa | null>(null);

  const lista = useMemo(() => {
    const termo = normalizar(busca);
    const l = caixas.filter((c) => {
      const a = alerta(c);
      if (modo === "recolher" && !["RECOLHER", "VENCIDO", "VENCE HOJE", "SEM PRAZO"].includes(a)) return false;
      if (filtro !== "TODOS" && c.situacao !== filtro && a !== filtro) return false;
      return normalizar([c.codigo, c.cliente, c.endereco, c.obs].join(" ")).includes(termo);
    });
    if (modo === "recolher") l.sort((a, b) => (a.prazo || "9999").localeCompare(b.prazo || "9999"));
    return l;
  }, [caixas, busca, filtro, modo]);

  const confirmarRecolhimento = useRecolhimento();

  return (
    <>
      <Cabecalho
        titulo={modo === "recolher" ? "Recolhimentos" : "Controle de caixas"}
        descricao={modo === "recolher" ? "Retiradas solicitadas e locações que precisam de atenção, por prazo." : "Cadastre, localize e atualize suas caixas de entulho."}
      >
        {modo === "caixas" && (
          <button className={`${btn.primario} hidden sm:inline-flex`} onClick={() => setJanela({ tipo: "nova" })}>
            + Nova caixa
          </button>
        )}
      </Cabecalho>

      <div className="sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-20 -mx-4 mb-3 space-y-2 bg-[#f3f6f3]/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0">
        <CampoBusca valor={busca} onChange={setBusca} sugestoes={sugestoes} placeholder="Buscar caixa, cliente ou endereço" />
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {(modo === "recolher" ? FILTROS_RECOLHER : FILTROS_CAIXAS).map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${filtro === f ? "bg-mata-700 text-white" : "bg-white text-stone-600 ring-1 ring-mata-100"}`}
            >
              {f === "TODOS" ? "Todos" : f}
            </button>
          ))}
        </div>
      </div>

      <p className="mb-2 text-xs text-stone-500">{lista.length} registro(s)</p>

      {lista.length === 0 ? (
        <Vazio>Nenhuma caixa encontrada.</Vazio>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => (
            <CartaoCaixa
              key={c.id}
              caixa={c}
              onEditar={() => setJanela({ tipo: "editar", caixa: c })}
              onNovaLocacao={() => setJanela({ tipo: "locacao", caixa: c })}
              onRecolher={() => confirmarRecolhimento(c)}
            />
          ))}
        </div>
      )}

      {modo === "caixas" && (
        <button
          onClick={() => setJanela({ tipo: "nova" })}
          aria-label="Nova caixa"
          className="nao-imprimir fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 grid size-14 place-items-center rounded-2xl bg-mata-700 text-3xl text-white shadow-xl active:scale-95 sm:hidden"
        >
          +
        </button>
      )}

      {janela && <JanelaCaixa abertura={janela} onFechar={() => setJanela(null)} />}
    </>
  );
}

/** Pergunta e confirma o recolhimento (a caixa volta DISPONÍVEL). */
export function useRecolhimento() {
  const { recolher } = useStore();
  const { aviso, confirmar } = useUI();
  return async function confirmarRecolhimento(c: Caixa) {
    if (!(await confirmar(`Confirma que a ${c.codigo} já foi retirada de ${c.endereco || "endereço não informado"}? Ela volta como DISPONÍVEL.`, { confirmar: "Recolhida" }))) return;
    try {
      await recolher(c.id);
      aviso(navigator.onLine ? `${c.codigo} recolhida e disponível.` : "Recolhimento salvo no celular; será enviado ao voltar a internet.");
    } catch (e) {
      aviso((e as Error).message);
    }
  };
}

export function CartaoCaixa({ caixa: c, onEditar, onNovaLocacao, onRecolher }: { caixa: Caixa; onEditar: () => void; onNovaLocacao: () => void; onRecolher: () => void }) {
  const { recebimentos } = useStore();
  const a = alerta(c);
  const d = diasAtePrazo(c);
  const rua = naRua(c);
  const fin = c.locacao ? financeiroLocacao(c.locacao, recebimentos) : null;
  const temGps = c.gps_lat != null && c.gps_lng != null;
  const mapa = temGps ? linkMapa(c.gps_lat!, c.gps_lng!) : c.endereco ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.endereco) : null;

  return (
    <article className={`flex flex-col rounded-2xl border bg-white p-4 shadow-sm ${a === "VENCIDO" || a === "RECOLHER" ? "border-red-100" : "border-mata-100"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold capitalize text-mata-900">{c.codigo}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Tag valor={c.situacao} />
            {a !== c.situacao && <Tag valor={a} />}
          </div>
        </div>
        {rua && d !== null && (
          <div className={`text-right text-xs font-semibold ${d < 0 ? "text-red-700" : d === 0 ? "text-amber-700" : "text-stone-500"}`}>
            {d < 0 ? `${Math.abs(d)} d de atraso` : d === 0 ? "vence hoje" : `faltam ${d} d`}
          </div>
        )}
      </div>

      {rua ? (
        <>
          <div className="mt-3 space-y-0.5 text-sm">
            <div className="font-semibold text-mata-950">{c.cliente || <span className="text-stone-400">Cliente não informado</span>}</div>
            <div className="text-stone-600">{c.endereco || <span className="text-stone-400">Sem endereço</span>}</div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-2.5 text-xs">
            <div>
              <div className="text-stone-500">Entrega</div>
              <div className="font-semibold">{formatarData(c.entrega)}</div>
            </div>
            <div>
              <div className="text-stone-500">Prazo final</div>
              <div className="font-semibold">{formatarData(c.prazo)}</div>
            </div>
          </div>

          {fin && (
            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-stone-600">
                {fin.valor == null ? "Valor não informado" : fin.saldo ? `Falta receber ${dinheiro(fin.saldo)}` : `Valor ${dinheiro(fin.valor)}`}
              </span>
              <Tag valor={fin.situacao} />
            </div>
          )}
          {temGps && <p className="mt-1.5 text-xs text-stone-500">📍 Local de entrega marcado no mapa</p>}
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {c.situacao === "PENDÊNCIA" ? `Pendência: ${c.obs || "verifique a caixa."}` : "No pátio, pronta para locar."}
        </p>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        <button className={`${btn.secundario} flex-1 py-2`} onClick={onEditar}>
          Editar
        </button>
        {mapa && rua && (
          <a className={`${btn.secundario} flex-1 py-2`} href={mapa} target="_blank" rel="noopener noreferrer">
            {temGps ? "📍 Mapa" : "Endereço"}
          </a>
        )}
        {rua ? (
          <button className={`${btn.primario} flex-1 py-2`} onClick={onRecolher}>
            Recolher
          </button>
        ) : (
          c.situacao !== "PENDÊNCIA" && (
            <button className={`${btn.primario} flex-1 py-2`} onClick={onNovaLocacao}>
              Nova locação
            </button>
          )
        )}
      </div>
    </article>
  );
}
