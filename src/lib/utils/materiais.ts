// Materiais da locação: totais e textos.
import type { Locacao, MaterialLocacao } from "@/lib/types";
import { dinheiro } from "./texto";

type Linha = Pick<MaterialLocacao, "nome" | "quantidade" | "total">;

/** Quantidade × preço com 2 casas, igual ao banco (contas em inteiros para não errar o centavo). */
export function totalMaterial(quantidade: number, preco: number): number {
  return Math.round((Math.round(quantidade * 1000) * Math.round(preco * 100)) / 1000) / 100;
}

export const somaMateriais = (l: Pick<MaterialLocacao, "total">[]): number => l.reduce((a, m) => a + Math.round(m.total * 100), 0) / 100;

/** Valor só da caixa (sem materiais), também em dados salvos no aparelho antes da migração 010. */
export function valorDaCaixa(l: Pick<Locacao, "valor" | "valor_caixa" | "valor_materiais">): number | null {
  if (l.valor_caixa !== undefined) return l.valor_caixa;
  return l.valor == null ? null : Math.round((l.valor - (l.valor_materiais ?? 0)) * 100) / 100;
}

export const quantidadeTexto = (q: number) => q.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** "Areia (1) · Brita (2,5)" */
export const listaMateriais = (l: Linha[]) => l.map((m) => `${m.nome} (${quantidadeTexto(m.quantidade)})`).join(" · ");

/** "Caixa 74: R$ 300,00 + Areia (1): R$ 150,00 = R$ 450,00" */
export function detalheCobranca(caixa: string, valorCaixa: number | null, materiais: Linha[], total: number | null): string {
  const nome = caixa.charAt(0).toUpperCase() + caixa.slice(1);
  if (valorCaixa == null) return `${nome}: valor não informado`;
  if (!materiais.length) return `${nome}: ${dinheiro(valorCaixa)}`;
  return `${nome}: ${dinheiro(valorCaixa)} + ${materiais.map((m) => `${m.nome} (${quantidadeTexto(m.quantidade)}): ${dinheiro(m.total)}`).join(" + ")} = ${dinheiro(total)}`;
}
