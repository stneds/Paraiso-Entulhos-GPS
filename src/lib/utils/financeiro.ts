// Financeiro das locações e da planilha antiga.
import type { Cliente, Locacao, Pagamento, Recebimento, SituacaoFinanceira } from "@/lib/types";
import { isNum, soma } from "./texto";

export interface ResumoFinanceiro {
  valor: number | null;
  pago: number;
  saldo: number | null;
  situacao: SituacaoFinanceira;
}

/** Valor, total pago e saldo de uma locação. */
export function financeiroLocacao(l: Pick<Locacao, "id" | "valor">, recebimentos: Recebimento[]): ResumoFinanceiro {
  const pago =
    Math.round(
      soma(
        recebimentos.filter((r) => r.locacao_id === l.id),
        (r) => Number(r.valor),
      ) * 100,
    ) / 100;
  const valor = l.valor == null ? null : Number(l.valor);
  const saldo = valor == null ? null : Math.max(0, Math.round((valor - pago) * 100) / 100);
  const situacao: SituacaoFinanceira = valor == null ? "A INFORMAR" : valor === 0 ? "SEM COBRANÇA" : pago >= valor ? "PAGO" : pago > 0 ? "PARCIAL" : "PENDENTE";
  return { valor, pago, saldo, situacao };
}

/** Registros antigos da planilha. */
export function situacaoFinanceira(p: Pagamento): SituacaoFinanceira {
  if (!isNum(p.devido)) return "A INFORMAR";
  if (p.devido === 0) return "SEM COBRANÇA";
  const pago = p.pago || 0;
  return pago >= p.devido ? "PAGO" : pago > 0 ? "PARCIAL" : "PENDENTE";
}

export function saldo(p: Pagamento): number | null {
  return isNum(p.devido) ? Math.max(0, p.devido - (p.pago || 0)) : null;
}

/** Nome atual do cliente (cadastro) com o nome gravado na locação como reserva. */
export function nomeCliente(l: Pick<Locacao, "cliente" | "cliente_id">, clientes: Map<string, Cliente>): string {
  return (l.cliente_id && clientes.get(l.cliente_id)?.nome) || l.cliente || "Cliente não informado";
}
