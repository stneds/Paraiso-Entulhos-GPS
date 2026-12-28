"use client";

import type { ReactNode } from "react";

// ---------------------------------------------------------------------
// Indicadores (KPIs)
// ---------------------------------------------------------------------
export function Kpi({
  rotulo,
  valor,
  detalhe,
  tom = "normal",
  onClick,
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: string;
  tom?: "normal" | "vermelho" | "amarelo" | "verde";
  onClick?: () => void;
}) {
  const corNum = {
    normal: "text-mata-900",
    vermelho: "text-red-700",
    amarelo: "text-amber-700",
    verde: "text-emerald-700",
  }[tom];
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      className={`flex min-h-[100px] min-w-0 flex-col rounded-2xl border border-mata-100 bg-white p-4 text-left shadow-sm ${onClick ? "transition active:scale-[.98] hover:border-mata-300" : ""}`}
    >
      <span className="text-xs font-medium text-stone-500">{rotulo}</span>
      <span className={`mt-1 break-words text-2xl font-extrabold tabular-nums sm:text-3xl ${corNum}`}>{valor}</span>
      {detalhe && <span className="mt-auto pt-1 text-xs text-stone-500">{detalhe}</span>}
    </Comp>
  );
}
