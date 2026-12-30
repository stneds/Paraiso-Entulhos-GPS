import { dinheiro, quantidadeTexto, resumoMateriais, type Movimento } from "@/lib/utils";

/** Quanto saiu de cada material nas locações mostradas. */
export function ResumoMateriais({ movimentos }: { movimentos: Movimento[] }) {
  const lista = resumoMateriais(movimentos);
  if (!lista.length) return null;
  return (
    <section aria-label="Resumo por material" className="mt-3 rounded-2xl border border-mata-100 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-mata-900">Resumo por material</h3>
      <ul className="mt-1 divide-y divide-stone-100 text-sm">
        {lista.map((m) => (
          <li key={m.chave} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block break-words font-semibold text-mata-950">{m.nome}</span>
              <span className="text-xs text-stone-500">
                {quantidadeTexto(m.quantidade)} {m.unidade} · {m.locacoes} locação(ões)
              </span>
            </span>
            <strong className="shrink-0 tabular-nums">{dinheiro(m.total)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
