"use client";

import { ROTULO_TIPO, detalheCobranca, diasDeAtraso, ehTroca, statusPrazo, dinheiro, diasComCliente, formatarData, type Dimensao, type GrupoMovimento } from "@/lib/utils";
import { Kpi, Painel, Tag } from "@/components/ui";
import { ResumoMateriais } from "./ResumoMateriais";

export function Detalhe({ grupo, dim }: { grupo?: GrupoMovimento; dim: Dimensao }) {
  if (!grupo || grupo.movimentos.length === 0) return <Painel>Nenhum movimento no período.</Painel>;
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <Kpi rotulo="Locações" valor={grupo.movimentos.length} />
        <Kpi rotulo="Coletar" valor={grupo.naRua} tom="vermelho" />
        <Kpi rotulo="Recolhidas" valor={grupo.recolhidas} tom="verde" />
      </div>
      <p className="mt-2 text-sm">
        Valor <strong>{dinheiro(grupo.valor)}</strong> · recebido <strong className="text-emerald-700">{dinheiro(grupo.pago)}</strong> · em aberto{" "}
        <strong className="text-red-700">{dinheiro(grupo.saldo)}</strong>
      </p>
      {grupo.valorMateriais > 0 && (
        <p className="mt-1 text-sm">
          Caixas <strong>{dinheiro(grupo.valor - grupo.valorMateriais)}</strong> · materiais <strong>{dinheiro(grupo.valorMateriais)}</strong>
        </p>
      )}
      {grupo.trocas > 0 && (
        <p className="mt-1 text-sm">
          Trocas <strong>{grupo.trocas}</strong> · valor das trocas <strong>{dinheiro(grupo.valorTrocas)}</strong>
        </p>
      )}
      <ResumoMateriais movimentos={grupo.movimentos} />

      <div className="mt-4 space-y-2">
        {grupo.movimentos.map((m) => {
          const dias = diasComCliente(m);
          const atraso = diasDeAtraso(m);
          return (
            <div key={m.id} className="break-inside-avoid rounded-2xl border border-mata-100 bg-white p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {/* Mostra o que NÃO é a dimensão escolhida */}
                  <div className="font-bold capitalize text-mata-950">{dim === "caixa" ? m.cliente : m.caixa}</div>
                  <div className="text-sm text-stone-600">{dim === "endereco" ? m.cliente : m.endereco || "Sem endereço"}</div>
                  <div className="text-xs text-stone-500">{ROTULO_TIPO[m.tipo]}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Tag valor={m.situacao} />
                  {ehTroca(m) && <Tag valor="Troca" />}
                  {m.situacao !== "RECOLHIDA" && statusPrazo(m) !== "NO PRAZO" && <Tag valor={statusPrazo(m)} />}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2 rounded-xl bg-stone-50 p-2 text-xs">
                <div>
                  <div className="text-stone-500">Entrega</div>
                  <div className="font-semibold">{formatarData(m.entrega)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Recolhida</div>
                  <div className="font-semibold">{m.recolhida_em ? formatarData(m.recolhida_em) : m.situacao === "RECOLHIDA" ? "sem data" : "a coletar"}</div>
                </div>
                <div>
                  <div className="text-stone-500">Prazo</div>
                  <div className="font-semibold">{formatarData(m.prazo)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Dias · atraso</div>
                  <div className="font-semibold">
                    {dias ?? "—"}
                    {atraso ? <span className="text-red-700"> · +{atraso}</span> : null}
                  </div>
                </div>
              </div>
              {m.materiais.length > 0 && <p className="mt-1.5 text-xs font-semibold text-mata-900">{detalheCobranca(m.caixa, m.valorCaixa, m.materiais, m.valor)}</p>}
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-stone-600">
                <span>
                  {m.valor == null ? "Valor não informado" : `Valor ${dinheiro(m.valor)} · pago ${dinheiro(m.pago)}`}
                  {m.saldo ? <strong className="text-red-700"> · falta {dinheiro(m.saldo)}</strong> : null}
                </span>
                <Tag valor={m.financeiro} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
