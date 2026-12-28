"use client";

import { useStore } from "@/lib/store";
import { formatarDataHora } from "@/lib/utils";
import { Cabecalho, Vazio } from "@/components/ui";

export function HistoricoPage() {
  const { historico } = useStore();
  return (
    <>
      <Cabecalho titulo="Histórico de alterações" descricao="Registrado no servidor, com a conta autora de cada mudança (últimas 300)." />
      {historico.length === 0 ? (
        <Vazio>Ainda não há alterações registradas.</Vazio>
      ) : (
        <ol className="relative space-y-1 border-l-2 border-mata-100 pl-5">
          {historico.map((h) => (
            <li key={h.id} className="relative rounded-2xl bg-white p-3 shadow-sm ring-1 ring-mata-100">
              <span className="absolute -left-[27px] top-4 size-3 rounded-full border-2 border-white bg-mata-500" />
              <div className="text-sm font-bold text-mata-900">{h.acao}</div>
              <div className="mt-0.5 text-sm text-stone-700">{h.detalhe}</div>
              <div className="mt-1 text-xs text-stone-500">
                {h.autor || "Importado"} · {formatarDataHora(h.em)}
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
