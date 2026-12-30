"use client";

// ---------------------------------------------------------------------
// Etiquetas de situação
// ---------------------------------------------------------------------
const VERMELHO = ["VENCIDO", "PENDENTE", "RECOLHER", "INADIMPLENTE"];

const AMARELO = ["PENDÊNCIA", "PARCIAL", "SEM PRAZO", "VENCE HOJE", "A INFORMAR", "RECOLHIDA COM ATRASO"];

const VERDE = ["PAGO", "DISPONÍVEL", "RECOLHIDA", "NO PRAZO", "SEM COBRANÇA"];

export function Tag({ valor }: { valor: string }) {
  const cor = VERMELHO.includes(valor)
    ? "bg-red-100 text-red-800"
    : AMARELO.includes(valor)
      ? "bg-amber-100 text-amber-800"
      : VERDE.includes(valor)
        ? "bg-emerald-100 text-emerald-800"
        : valor === "LOCADO"
          ? "bg-sky-100 text-sky-800"
          : valor === "Troca"
            ? "bg-violet-100 text-violet-800"
            : "bg-stone-100 text-stone-700";
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-bold tracking-wide ${cor}`}>{valor}</span>;
}
