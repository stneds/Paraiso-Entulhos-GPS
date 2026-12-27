import type { Alerta, Caixa, Cliente, Locacao, Pagamento, Recebimento, SituacaoFinanceira } from "./types";

const TZ = "America/Fortaleza";

/** Data de hoje (AAAA-MM-DD) no fuso da empresa. */
export function hoje(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function somarDias(iso: string, dias: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Data (AAAA-MM-DD) de um timestamp, no fuso da empresa. */
export function dataLocal(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function formatarData(iso: string | null | undefined): string {
  const d = dataLocal(iso);
  return d ? d.split("-").reverse().join("/") : "—";
}

export function formatarDataHora(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: TZ }) : "—";
}

export function dinheiro(v: number | null | undefined): string {
  return v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Remove acentos e padroniza para comparação/busca. */
export function normalizar(v: unknown): string {
  return String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

export const chaveCliente = (s: string | null | undefined) => normalizar(s).trim().replace(/\s+/g, " ");

export function diasAtePrazo(c: Pick<Caixa, "prazo">): number | null {
  if (!c.prazo) return null;
  return Math.round((Date.parse(c.prazo + "T00:00:00Z") - Date.parse(hoje() + "T00:00:00Z")) / 86400000);
}

/** Mesma regra da coluna "Alerta" da planilha. */
export function alerta(c: Caixa): Alerta {
  if (c.situacao === "RECOLHER") return "RECOLHER";
  if (c.situacao !== "LOCADO") return c.situacao || "PENDÊNCIA";
  const d = diasAtePrazo(c);
  if (d === null) return "SEM PRAZO";
  if (d < 0) return "VENCIDO";
  if (d === 0) return "VENCE HOJE";
  return "NO PRAZO";
}

export const naRua = (c: Pick<Caixa, "situacao" | "locacao_id">) => !!c.locacao_id || c.situacao === "LOCADO" || c.situacao === "RECOLHER";

export function soma<T>(lista: T[], f: (x: T) => number | null | undefined): number {
  return lista.reduce((a, x) => {
    const v = f(x);
    return a + (isNum(v) ? v : 0);
  }, 0);
}

export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function linkMapa(lat: number, lng: number): string {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${lat},${lng}`);
}

// ---------- Financeiro ----------
export interface ResumoFinanceiro {
  valor: number | null;
  pago: number;
  saldo: number | null;
  situacao: SituacaoFinanceira;
}

/** Valor, total pago e saldo de uma locação. */
export function financeiroLocacao(l: Pick<Locacao, "id" | "valor">, recebimentos: Recebimento[]): ResumoFinanceiro {
  const pago = Math.round(soma(recebimentos.filter((r) => r.locacao_id === l.id), (r) => Number(r.valor)) * 100) / 100;
  const valor = l.valor == null ? null : Number(l.valor);
  const saldo = valor == null ? null : Math.max(0, Math.round((valor - pago) * 100) / 100);
  const situacao: SituacaoFinanceira =
    valor == null ? "A INFORMAR" : valor === 0 ? "SEM COBRANÇA" : pago >= valor ? "PAGO" : pago > 0 ? "PARCIAL" : "PENDENTE";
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

// ---------- Identificação das caixas ----------
/**
 * Padroniza a identificação: "caixa10", "CAIXA-10", "cx 10" e "10" viram "caixa 10".
 * Números de um dígito ganham zero à esquerda ("caixa 05"), como nas caixas já cadastradas.
 */
export function normalizarCodigo(bruto: string): string {
  let s = bruto.normalize("NFC").trim().toLowerCase();
  s = s.replace(/[_\-./\\#:]+/g, " ");
  s = s.replace(/(\p{L})(\d)/gu, "$1 $2").replace(/(\d)(\p{L})/gu, "$1 $2");
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/^(cx|cax|caixa?)\b/, "caixa");
  if (/^\d+$/.test(s)) s = "caixa " + s;
  s = s.replace(/(^|\s)(\d)(?=\s|$)/g, (_, antes: string, d: string) => `${antes}0${d}`);
  return s.slice(0, 70);
}

/** Número da caixa a partir do código ("caixa 059" → 59). */
export function numeroCaixa(codigo: string): number | null {
  const m = codigo.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

/** Duas identificações representam a mesma caixa? */
export function mesmaCaixa(a: string, b: string): boolean {
  const na = normalizarCodigo(a);
  const nb = normalizarCodigo(b);
  if (na === nb) return true;
  const semNum = (s: string) => s.replace(/\d+/g, "#");
  return semNum(na) === semNum(nb) && numeroCaixa(na) !== null && numeroCaixa(na) === numeroCaixa(nb);
}

// ---------- Documentos e contato ----------
export const soDigitos = (s: string) => s.replace(/\D/g, "");

export function formatarDocumento(v: string): string {
  const d = soDigitos(v).slice(0, 14);
  if (d.length <= 11)
    return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

function cpfValido(c: string): boolean {
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

function cnpjValido(c: string): boolean {
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((a, p, i) => a + p * Number(c[i]), 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}

/** Retorna a mensagem de erro, ou "" quando o CPF/CNPJ é válido (ou está vazio). */
export function validarDocumento(v: string): string {
  const d = soDigitos(v);
  if (!d) return "";
  if (d.length === 11) return cpfValido(d) ? "" : "CPF inválido.";
  if (d.length === 14) return cnpjValido(d) ? "" : "CNPJ inválido.";
  return "CPF deve ter 11 dígitos e CNPJ 14.";
}

export function formatarTelefone(v: string): string {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function validarTelefone(v: string): string {
  const d = soDigitos(v);
  return !d || d.length === 10 || d.length === 11 ? "" : "Telefone deve ter DDD + número.";
}

export function validarEmail(v: string): string {
  return !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? "" : "E-mail inválido.";
}

export function linkWhatsApp(telefone: string, texto: string): string | null {
  const d = soDigitos(telefone);
  if (d.length < 10) return null;
  return `https://wa.me/55${d}?text=${encodeURIComponent(texto)}`;
}

// ---------- Arquivos ----------
export function baixarArquivo(nome: string, conteudo: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ---------- Relatório de movimento ----------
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
  valor: number | null;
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
  valor: number;
  pago: number;
  saldo: number;
}

export const chaveCaixa = (s: string) => normalizar(s).replace(/\s+/g, " ").trim();

export function paraMovimento(l: Locacao, recebimentos: Recebimento[], clientes: Map<string, Cliente>, situacaoCaixa?: string): Movimento {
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
    valor: f.valor,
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
    if (!grupos.has(chave)) grupos.set(chave, { chave, nome: bruto.trim(), movimentos: [], naRua: 0, recolhidas: 0, valor: 0, pago: 0, saldo: 0 });
    const g = grupos.get(chave)!;
    g.movimentos.push(m);
    if (m.situacao === "RECOLHIDA") g.recolhidas++;
    else g.naRua++;
    if (isNum(m.valor)) g.valor += m.valor;
    g.pago += m.pago;
    if (isNum(m.saldo)) g.saldo += m.saldo;
  }
  return [...grupos.values()].sort((a, b) =>
    dim === "caixa"
      ? a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })
      : b.movimentos.length - a.movimentos.length || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/** Dias que a caixa ficou (ou está) com o cliente. */
export function diasComCliente(m: Pick<Movimento, "entrega" | "recolhida_em" | "situacao">): number | null {
  if (!m.entrega) return null;
  const fim = m.recolhida_em ? dataLocal(m.recolhida_em) : m.situacao === "RECOLHIDA" ? null : hoje();
  if (!fim) return null;
  return Math.max(0, Math.round((Date.parse(fim + "T00:00:00Z") - Date.parse(m.entrega + "T00:00:00Z")) / 86400000));
}

// ---------- Status para relatórios ----------
export const STATUS_RELATORIO = [
  "TODOS",
  "COLETAR",
  "VENCIDO",
  "VENCE HOJE",
  "NO PRAZO",
  "SEM PRAZO",
  "RECOLHER",
  "RECOLHIDA",
  "RECOLHIDA COM ATRASO",
  "EM ABERTO",
] as const;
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

// ---------- Períodos ----------
export function mesAtual(): string {
  return hoje().slice(0, 7);
}
export function limitesDoMes(mes: string): { de: string; ate: string } {
  const [a, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, "0")}` };
}
export function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return d.toISOString().slice(0, 7);
}
export function mesSeguinte(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m, 1));
  return d.toISOString().slice(0, 7);
}
export function nomeDoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const s = new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------- Busca rápida ----------
/** "59" encontra "caixa 59"; texto livre busca em código, cliente e endereço. */
export function buscarCaixas(caixas: Caixa[], termo: string): Caixa[] {
  const t = termo.trim();
  if (!t) return [];
  const so = t.replace(/^caixa\s*/i, "");
  if (/^\d+$/.test(so)) {
    const n = Number(so);
    const exatas = caixas.filter((c) => numeroCaixa(c.codigo) === n);
    if (exatas.length) return exatas;
    return caixas.filter((c) => String(numeroCaixa(c.codigo) ?? "").startsWith(so));
  }
  const nt = normalizar(t);
  return caixas.filter((c) => normalizar([c.codigo, c.cliente, c.endereco].join(" ")).includes(nt));
}
