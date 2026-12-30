"use client";

import { useMemo } from "react";
import { useStore, type RecebimentoComLocacao } from "@/lib/store";
import { dinheiro, ehTroca, formatarData, mesAnterior, mesSeguinte, nomeCliente, nomeDoMes } from "@/lib/utils";
import { Tag, Vazio, btn, campo } from "@/components/ui";

export function Recebidos({
  mes,
  setMes,
  lista,
  erro,
  clientesPorId,
}: {
  mes: string;
  setMes: (m: string) => void;
  lista: RecebimentoComLocacao[] | null;
  erro: string;
  clientesPorId: ReturnType<typeof useStore>["clientesPorId"];
}) {
  const porForma = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of lista ?? []) m.set(r.forma, (m.get(r.forma) ?? 0) + r.valor);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [lista]);

  return (
    <>
      <div className="mb-3 flex gap-2">
        <button type="button" className={`${btn.secundario} px-3`} onClick={() => setMes(mesAnterior(mes))} aria-label="Mês anterior">
          ‹
        </button>
        <input className={campo} type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
        <button type="button" className={`${btn.secundario} px-3`} onClick={() => setMes(mesSeguinte(mes))} aria-label="Próximo mês">
          ›
        </button>
      </div>
      {erro ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{erro}</p>
      ) : !lista ? (
        <p className="py-6 text-center text-sm text-stone-500">Carregando…</p>
      ) : lista.length === 0 ? (
        <Vazio>Nenhum pagamento recebido em {nomeDoMes(mes).toLowerCase()}.</Vazio>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {porForma.map(([forma, v]) => (
              <span key={forma} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-mata-900 ring-1 ring-mata-100">
                {forma}: {dinheiro(v)}
              </span>
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl border border-mata-100 bg-white shadow-sm">
            <ul className="divide-y divide-stone-100">
              {lista.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-mata-950">{r.locacoes ? nomeCliente(r.locacoes, clientesPorId) : "—"}</div>
                    <div className="mt-0.5 text-xs capitalize text-stone-500">
                      {formatarData(r.data)} · {r.locacoes?.caixa_codigo ?? "—"} · {r.forma.toLowerCase()}
                    </div>
                  </div>
                  {ehTroca(r.locacoes) && <Tag valor="Troca" />}
                  <div className="shrink-0 font-bold tabular-nums text-emerald-700">{dinheiro(r.valor)}</div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}
