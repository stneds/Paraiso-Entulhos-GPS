"use client";

import { ROTULO_TIPO, detalheCobranca, diasDeAtraso, ehTroca, statusPrazo, dinheiro, formatarData, type Movimento } from "@/lib/utils";
import { Tag } from "@/components/ui";

/** Lista plana das locações filtradas: tabela no computador e cartões no celular (e na impressão em tabela). */
export function ListaLocacoes({ lista, telefone }: { lista: Movimento[]; telefone: (m: Movimento) => string | null }) {
  if (!lista.length) return <p className="mt-3 rounded-2xl border border-mata-100 bg-white p-6 text-center text-sm text-stone-500">Nenhuma locação neste filtro.</p>;
  return (
    <>
      <p className="mt-3 text-xs text-stone-500">{lista.length} locação(ões)</p>
      {/* Tabela (computador e impressão) */}
      <div className="mt-1 hidden overflow-x-auto rounded-2xl border border-mata-100 bg-white shadow-sm md:block print:block print:overflow-visible print:border-0 print:shadow-none">
        <table className="w-full text-left text-sm">
          <thead className="bg-mata-50 text-[11px] uppercase tracking-wide text-mata-800">
            <tr>
              <th className="px-3 py-2">Caixa</th>
              <th className="px-3 py-2">Tipo</th>
              <th className="px-3 py-2">Cliente</th>
              <th className="px-3 py-2">Endereço</th>
              <th className="px-3 py-2">Entrega</th>
              <th className="px-3 py-2">Prazo</th>
              <th className="px-3 py-2 text-right">Atraso</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2 text-right">Em aberto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {lista.map((m) => {
              const atraso = diasDeAtraso(m);
              const st = statusPrazo(m);
              return (
                <tr key={m.id} className="break-inside-avoid align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-semibold capitalize text-mata-950">{m.caixa}</td>
                  <td className="px-3 py-2 text-stone-600">{ROTULO_TIPO[m.tipo]}</td>
                  <td className="px-3 py-2">
                    <div className="font-semibold text-mata-950">{m.cliente}</div>
                    {telefone(m) && <div className="text-xs text-stone-500">{telefone(m)}</div>}
                    {m.materiais.length > 0 && <div className="mt-0.5 text-xs text-stone-600">{detalheCobranca(m.caixa, m.valorCaixa, m.materiais, m.valor)}</div>}
                  </td>
                  <td className="max-w-[16rem] px-3 py-2 text-stone-600">{m.endereco || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2">{formatarData(m.entrega)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{formatarData(m.prazo)}</td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums ${atraso ? "text-red-700" : "text-stone-400"}`}>{atraso ? `${atraso} d` : "—"}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Tag valor={st} />
                      {m.situacao === "RECOLHER" && <Tag valor="RECOLHER" />}
                    </div>
                    {m.recolhida_em && <div className="mt-0.5 text-[11px] text-stone-500">em {formatarData(m.recolhida_em)}</div>}
                  </td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${m.saldo ? "font-semibold text-red-700" : "text-stone-400"}`}>
                    {m.valor == null ? "s/ valor" : m.saldo ? dinheiro(m.saldo) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Cartões (celular) */}
      <div className="mt-1 space-y-2 md:hidden print:hidden">
        {lista.map((m) => {
          const atraso = diasDeAtraso(m);
          return (
            <div key={m.id} className="rounded-2xl border border-mata-100 bg-white p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold capitalize text-mata-950">{m.caixa}</div>
                  <div className="text-sm font-semibold text-mata-900">{m.cliente}</div>
                  {telefone(m) && <div className="text-xs text-stone-500">{telefone(m)}</div>}
                  <div className="text-xs text-stone-600">{m.endereco || "Sem endereço"}</div>
                  <div className="text-xs text-stone-500">{ROTULO_TIPO[m.tipo]}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Tag valor={statusPrazo(m)} />
                  {ehTroca(m) && <Tag valor="Troca" />}
                  {m.situacao === "RECOLHER" && <Tag valor="RECOLHER" />}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2 text-xs">
                <div>
                  <div className="text-stone-500">Entrega</div>
                  <div className="font-semibold">{formatarData(m.entrega)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Prazo</div>
                  <div className="font-semibold">{formatarData(m.prazo)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Atraso</div>
                  <div className={`font-bold ${atraso ? "text-red-700" : ""}`}>{atraso ? `${atraso} dia(s)` : "—"}</div>
                </div>
              </div>
              {m.materiais.length > 0 && <div className="mt-1.5 text-xs text-stone-600">{detalheCobranca(m.caixa, m.valorCaixa, m.materiais, m.valor)}</div>}
              {(m.saldo || m.recolhida_em) && (
                <div className="mt-1.5 flex justify-between text-xs text-stone-600">
                  <span>{m.recolhida_em ? `Recolhida em ${formatarData(m.recolhida_em)}` : ""}</span>
                  {m.saldo ? <strong className="text-red-700">falta {dinheiro(m.saldo)}</strong> : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
