// Relatórios: movimento das caixas, agrupamentos e status.
import type { Cliente, Locacao, MaterialLocacao, Recebimento, SituacaoFinanceira, TipoLocacao } from "@/lib/types";
import { chaveCliente, isNum, normalizar } from "./texto";
import { dataLocal, hoje } from "./datas";
import { ehTroca } from "./caixas";
import { valorDaCaixa } from "./materiais";
import { financeiroLocacao, nomeCliente } from "./financeiro";

/** Uma locação (entrega → recolhimento) de uma caixa, com o financeiro dela. */
export interface Movimento {
  id: string;
  caixa: string;
  cliente: string;
  cliente_id: string | null;
  endereco: string | null;
  entrega: string | null;
  prazo: string | null;
  recolhida_em: string | null;
  situacao: string;
  tipo: TipoLocacao;
  /** Total: caixa + materiais. */
  valor: number | null;
  valorCaixa: number | null;
  valorMateriais: number;
  materiais: MaterialLocacao[];
  pago: number;
  saldo: number | null;
  financeiro: SituacaoFinanceira;
}

export type Dimensao = "cliente" | "caixa" | "endereco";

export interface GrupoMovimento {
  chave: string;
  nome: string;
  movimentos: Movimento[];
  naRua: number;
  recolhidas: number;
  /** Quantas das locações são trocas e quanto elas somam (já incluído em `valor`). */
  trocas: number;
  valorTrocas: number;
  /** Parte de `valor` que é de materiais. */
  valorMateriais: number;
  valor: number;
  pago: number;
  saldo: number;
}

export const chaveCaixa = (s: string) => normalizar(s).replace(/\s+/g, " ").trim();

/** Locação cancelada (lançada por engano) nunca existiu na rua: não vira movimento (null). */
export function paraMovimento(l: Locacao, recebimentos: Recebimento[], clientes: Map<string, Cliente>, materiais: MaterialLocacao[], situacaoCaixa?: string): Movimento | null {
  if (l.status === "cancelada") return null;
  const f = financeiroLocacao(l, recebimentos);
  return {
    id: l.id,
    caixa: l.caixa_codigo,
    cliente: nomeCliente(l, clientes),
    cliente_id: l.cliente_id,
    endereco: l.endereco,
    entrega: l.entrega,
    prazo: l.prazo,
    recolhida_em: l.recolhida_em,
    situacao: l.status === "ativa" ? (situacaoCaixa ?? "LOCADO") : "RECOLHIDA",
    tipo: l.tipo ?? "locacao",
    valor: f.valor,
    valorCaixa: valorDaCaixa(l),
    valorMateriais: l.valor_materiais ?? 0,
    materiais,
    pago: f.pago,
    saldo: f.saldo,
    financeiro: f.situacao,
  };
}

/** Filtra pela data de entrega dentro do período (AAAA-MM-DD, inclusivo). */
export function noPeriodo(m: Pick<Movimento, "entrega">, de?: string, ate?: string): boolean {
  if (!de && !ate) return true;
  if (!m.entrega) return false;
  return (!de || m.entrega >= de) && (!ate || m.entrega <= ate);
}

export function agrupar(lista: Movimento[], dim: Dimensao): GrupoMovimento[] {
  const grupos = new Map<string, GrupoMovimento>();
  for (const m of lista) {
    const bruto = dim === "cliente" ? m.cliente : dim === "caixa" ? m.caixa : m.endereco || "";
    const chave = dim === "cliente" ? m.cliente_id || chaveCliente(bruto) : dim === "caixa" ? chaveCaixa(bruto) : chaveCliente(bruto);
    if (!chave) continue;
    if (!grupos.has(chave))
      grupos.set(chave, {
        chave,
        nome: bruto.trim(),
        movimentos: [],
        naRua: 0,
        recolhidas: 0,
        trocas: 0,
        valorTrocas: 0,
        valorMateriais: 0,
        valor: 0,
        pago: 0,
        saldo: 0,
      });
    const g = grupos.get(chave)!;
    g.movimentos.push(m);
    if (m.situacao === "RECOLHIDA") g.recolhidas++;
    else g.naRua++;
    if (isNum(m.valor)) g.valor += m.valor;
    g.valorMateriais += m.valorMateriais;
    if (ehTroca(m)) {
      g.trocas++;
      g.valorTrocas += m.valor ?? 0;
    }
    g.pago += m.pago;
    if (isNum(m.saldo)) g.saldo += m.saldo;
  }
  return [...grupos.values()].sort((a, b) =>
    dim === "caixa" ? a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }) : b.movimentos.length - a.movimentos.length || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

export interface TotalMaterial {
  chave: string;
  nome: string;
  unidade: string;
  quantidade: number;
  locacoes: number;
  total: number;
}

/** Quantidade e valor de cada material (separado por unidade, se ela mudou no cadastro). */
export function resumoMateriais(lista: Movimento[]): TotalMaterial[] {
  const m = new Map<string, TotalMaterial>();
  for (const mov of lista)
    for (const x of mov.materiais) {
      const chave = `${x.material_id}|${x.unidade}`;
      const t = m.get(chave) ?? { chave, nome: x.nome, unidade: x.unidade, quantidade: 0, locacoes: 0, total: 0 };
      t.quantidade = Math.round((t.quantidade + x.quantidade) * 1000) / 1000;
      t.total = Math.round((t.total + x.total) * 100) / 100;
      t.locacoes++;
      m.set(chave, t);
    }
  return [...m.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Dias que a caixa ficou (ou está) com o cliente. */
export function diasComCliente(m: Pick<Movimento, "entrega" | "recolhida_em" | "situacao">): number | null {
  if (!m.entrega) return null;
  const fim = m.recolhida_em ? dataLocal(m.recolhida_em) : m.situacao === "RECOLHIDA" ? null : hoje();
  if (!fim) return null;
  return Math.max(0, Math.round((Date.parse(fim + "T00:00:00Z") - Date.parse(m.entrega + "T00:00:00Z")) / 86400000));
}

export const TIPOS_RELATORIO = ["TODOS", "LOCACOES", "TROCAS"] as const;
export type TipoRelatorio = (typeof TIPOS_RELATORIO)[number];
export const ROTULO_TIPO_RELATORIO: Record<TipoRelatorio, string> = { TODOS: "Tudo", LOCACOES: "Só locações", TROCAS: "Só trocas" };
export const casaTipo = (m: Pick<Movimento, "tipo">, t: TipoRelatorio) => t === "TODOS" || ehTroca(m) === (t === "TROCAS");

export const STATUS_RELATORIO = ["TODOS", "COLETAR", "VENCIDO", "VENCE HOJE", "NO PRAZO", "SEM PRAZO", "RECOLHER", "RECOLHIDA", "RECOLHIDA COM ATRASO", "EM ABERTO"] as const;

export type StatusRelatorio = (typeof STATUS_RELATORIO)[number];

export const ROTULO_STATUS: Record<StatusRelatorio, string> = {
  TODOS: "Todos",
  COLETAR: "Coletar",
  VENCIDO: "Prazo vencido",
  "VENCE HOJE": "Vence hoje",
  "NO PRAZO": "No prazo",
  "SEM PRAZO": "Sem prazo",
  RECOLHER: "Para recolher",
  RECOLHIDA: "Recolhidas",
  "RECOLHIDA COM ATRASO": "Recolhidas com atraso",
  "EM ABERTO": "Pagamento em aberto",
};

/** Status que descrevem a situação atual da caixa na rua (independem do mês de entrega). */
export const STATUS_ATUAIS: StatusRelatorio[] = ["COLETAR", "VENCIDO", "VENCE HOJE", "NO PRAZO", "SEM PRAZO", "RECOLHER"];

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate + "T00:00:00Z") - Date.parse(de + "T00:00:00Z")) / 86400000);

/**
 * Dias além do prazo final: na rua conta até hoje; recolhida conta até a data do recolhimento.
 * 0 = dentro do prazo; null = sem prazo ou sem data de recolhimento.
 */
export function diasDeAtraso(m: Pick<Movimento, "prazo" | "recolhida_em" | "situacao">): number | null {
  if (!m.prazo) return null;
  const fim = m.situacao !== "RECOLHIDA" ? hoje() : m.recolhida_em ? dataLocal(m.recolhida_em) : null;
  if (!fim) return null;
  return Math.max(0, diasEntre(m.prazo, fim));
}

/** Situação do prazo de uma locação, para mostrar e exportar. */
export function statusPrazo(m: Pick<Movimento, "prazo" | "recolhida_em" | "situacao">): string {
  const atraso = diasDeAtraso(m);
  if (m.situacao === "RECOLHIDA") return atraso ? "RECOLHIDA COM ATRASO" : "RECOLHIDA";
  if (!m.prazo) return "SEM PRAZO";
  const d = diasEntre(hoje(), m.prazo);
  return d < 0 ? "VENCIDO" : d === 0 ? "VENCE HOJE" : "NO PRAZO";
}

export function casaStatus(m: Movimento, s: StatusRelatorio): boolean {
  const rua = m.situacao !== "RECOLHIDA";
  switch (s) {
    case "TODOS":
      return true;
    case "COLETAR":
      return rua;
    case "RECOLHER":
      return m.situacao === "RECOLHER";
    case "RECOLHIDA":
      return !rua;
    case "EM ABERTO":
      return (m.saldo ?? 0) > 0;
    default:
      return statusPrazo(m) === s;
  }
}
