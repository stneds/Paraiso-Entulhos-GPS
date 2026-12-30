"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Caixa } from "@/lib/types";
import { alerta, buscarCaixas, diasAtePrazo, dinheiro, financeiroLocacao, formatarData, linkMapa, listaMateriais, naRua, podeTrocar } from "@/lib/utils";
import { MenuAcoes, Tag, btn, useUI } from "@/components/ui";
import { JanelaCaixa, type AberturaCaixa } from "@/modules/boxes/forms/CaixaForm";

/** Busca rápida: digita o número da caixa, vê onde ela está e age em um toque. */
export function BuscarPage({ termoInicial = "" }: { termoInicial?: string }) {
  const { caixas } = useStore();
  const [termo, setTermo] = useState(termoInicial);
  const [janela, setJanela] = useState<AberturaCaixa | null>(null);
  const resultados = useMemo(() => buscarCaixas(caixas, termo), [caixas, termo]);

  return (
    <>
      <div className="mb-4">
        <h1 className="text-2xl font-extrabold text-mata-900">Buscar caixa</h1>
        <p className="mt-1 text-sm text-stone-500">Digite o número da caixa (ex.: 59), o cliente ou o endereço.</p>
      </div>

      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-xl text-stone-400">⌕</span>
        <input
          autoFocus
          type="search"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Nº da caixa, cliente ou endereço"
          aria-label="Buscar caixa"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          className="w-full rounded-2xl border-2 border-mata-200 bg-white py-4 pl-12 pr-4 text-xl font-semibold text-mata-950 shadow-sm outline-none transition focus:border-mata-500 focus:ring-4 focus:ring-mata-100"
        />
      </div>

      <div className="mt-4 space-y-3">
        {!termo.trim() ? (
          <Atalhos aoEscolher={setTermo} />
        ) : resultados.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-mata-200 bg-white p-8 text-center text-sm text-stone-500">Nenhuma caixa encontrada para “{termo}”.</p>
        ) : (
          <>
            {resultados.length > 1 && <p className="text-xs text-stone-500">{resultados.length} caixas encontradas</p>}
            {resultados.slice(0, 30).map((c) => (
              <Resultado key={c.id} caixa={c} destaque={resultados.length === 1} abrir={setJanela} />
            ))}
          </>
        )}
      </div>

      {janela && <JanelaCaixa abertura={janela} onFechar={() => setJanela(null)} />}
    </>
  );
}

function Atalhos({ aoEscolher }: { aoEscolher: (t: string) => void }) {
  const { caixas } = useStore();
  const vencidas = caixas.filter((c) => ["VENCIDO", "RECOLHER"].includes(alerta(c))).slice(0, 12);
  if (!vencidas.length) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-stone-500">Para recolher agora</p>
      <div className="flex flex-wrap gap-2">
        {vencidas.map((c) => (
          <button key={c.id} onClick={() => aoEscolher(c.codigo)} className="rounded-full bg-white px-3 py-1.5 text-sm font-semibold capitalize text-red-800 ring-1 ring-red-100">
            {c.codigo}
          </button>
        ))}
      </div>
    </div>
  );
}

function Resultado({ caixa: c, destaque, abrir }: { caixa: Caixa; destaque: boolean; abrir: (a: AberturaCaixa) => void }) {
  const { recolher, recebimentos } = useStore();
  const { aviso, confirmar } = useUI();
  const a = alerta(c);
  const d = diasAtePrazo(c);
  const rua = naRua(c);
  const livre = !rua && c.situacao !== "PENDÊNCIA";
  const fin = c.locacao ? financeiroLocacao(c.locacao, recebimentos) : null;
  const temGps = c.gps_lat != null && c.gps_lng != null;
  const mapa = temGps ? linkMapa(c.gps_lat!, c.gps_lng!) : c.endereco ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.endereco) : null;

  async function soRecolher() {
    if (!(await confirmar(`Confirma que a ${c.codigo} foi retirada de ${c.endereco || "endereço não informado"}? Ela volta como DISPONÍVEL.`, { confirmar: "Recolhida" }))) return;
    try {
      await recolher(c.id);
      aviso(`${c.codigo} recolhida e disponível.`);
    } catch (e) {
      aviso((e as Error).message);
    }
  }

  return (
    <article className={`rounded-3xl border bg-white shadow-sm ${destaque ? "border-mata-300 p-5" : "border-mata-100 p-4"}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className={`font-extrabold capitalize text-mata-900 ${destaque ? "text-3xl" : "text-xl"}`}>{c.codigo}</h2>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Tag valor={c.situacao} />
            {a !== c.situacao && <Tag valor={a} />}
          </div>
        </div>
        <div className="flex items-start gap-1">
          {rua && d !== null && (
            <div
              className={`rounded-xl px-2.5 py-1.5 text-right text-xs font-bold ${d < 0 ? "bg-red-50 text-red-700" : d === 0 ? "bg-amber-50 text-amber-700" : "bg-stone-50 text-stone-600"}`}
            >
              {d < 0 ? `${Math.abs(d)} dias de atraso` : d === 0 ? "vence hoje" : `faltam ${d} dias`}
            </div>
          )}
          {c.locacao && (
            <MenuAcoes rotulo={`Mais opções da ${c.codigo}`} acoes={[{ rotulo: "Cancelar lançamento", perigo: true, onClick: () => abrir({ tipo: "cancelar", caixa: c }) }]} />
          )}
        </div>
      </div>

      {rua ? (
        <div className="mt-4 rounded-2xl bg-mata-50 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-mata-700">Onde está</div>
          <div className={`mt-1 font-bold text-mata-950 ${destaque ? "text-lg" : ""}`}>{c.endereco || "Endereço não informado"}</div>
          <div className="text-sm text-stone-700">{c.cliente || "Cliente não informado"}</div>
          <div className="mt-2 text-xs text-stone-500">
            Entregue em {formatarData(c.entrega)} · prazo {formatarData(c.prazo)}
            {temGps && " · local marcado no mapa"}
          </div>
          {c.materiais.length > 0 && <div className="mt-1 truncate text-xs text-stone-600">Materiais: {listaMateriais(c.materiais)}</div>}
          {fin && (
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-mata-100 pt-2 text-xs">
              <span>{fin.valor == null ? "Valor não informado" : fin.saldo ? `Falta receber ${dinheiro(fin.saldo)}` : `Valor ${dinheiro(fin.valor)}`}</span>
              <Tag valor={fin.situacao} />
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
          {c.situacao !== "PENDÊNCIA" ? "Caixa disponível no pátio. Pronta para uma nova locação." : <>Registro com pendência: {c.obs || "verifique os dados da caixa."}</>}
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        {/* Mesmo tamanho e destaque: quem só quer recolher não pode cair no lançamento por engano. */}
        {rua && (
          <>
            <button className={`${btn.primario} px-3 py-3.5 text-base leading-tight`} onClick={soRecolher}>
              Só recolher
            </button>
            <button className={`${btn.primario} px-3 py-3.5 text-base leading-tight`} onClick={() => abrir({ tipo: "locacao", caixa: c })}>
              Recolher e lançar novo cliente
            </button>
          </>
        )}
        {podeTrocar(c) && (
          <button className={`${btn.primario} col-span-2 py-3.5 text-base`} onClick={() => abrir({ tipo: "trocar", caixa: c })}>
            Trocar
          </button>
        )}
        {livre && (
          <button className={`${btn.primario} col-span-2 py-3.5 text-base`} onClick={() => abrir({ tipo: "locacao", caixa: c })}>
            + Nova locação
          </button>
        )}
        {mapa && rua && (
          <a className={btn.secundario} href={mapa} target="_blank" rel="noopener noreferrer">
            📍 Mapa
          </a>
        )}
        <button className={`${btn.secundario} ${mapa && rua ? "" : "col-span-2"}`} onClick={() => abrir({ tipo: "editar", caixa: c })}>
          {rua ? "Editar locação" : "Editar caixa"}
        </button>
      </div>
    </article>
  );
}
