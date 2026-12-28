import { diasDeAtraso, type Movimento } from "@/lib/utils";

export type Ordem = "atraso" | "prazo" | "entrega" | "cliente" | "caixa";

export const ORDENS: [Ordem, string][] = [
  ["atraso", "Maior atraso"],
  ["prazo", "Prazo mais antigo"],
  ["entrega", "Entrega mais recente"],
  ["cliente", "Cliente (A–Z)"],
  ["caixa", "Caixa"],
];

export function ordenar(lista: Movimento[], ordem: Ordem): Movimento[] {
  const l = lista.slice();
  const txt = (a: string | null, b: string | null) => (a || "￿").localeCompare(b || "￿", "pt-BR", { numeric: true });
  l.sort((a, b) => {
    switch (ordem) {
      case "atraso":
        return (diasDeAtraso(b) ?? -1) - (diasDeAtraso(a) ?? -1) || txt(a.prazo, b.prazo);
      case "prazo":
        return txt(a.prazo, b.prazo);
      case "entrega":
        return (b.entrega || "").localeCompare(a.entrega || "");
      case "cliente":
        return txt(a.cliente, b.cliente) || txt(a.caixa, b.caixa);
      case "caixa":
        return txt(a.caixa, b.caixa);
    }
  });
  return l;
}
