import type { Alerta, Caixa, Locacao, Pagamento, SituacaoFinanceira } from "./types";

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

export function formatarData(iso: string | null | undefined): string {
  return iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—";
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

export function situacaoFinanceira(p: Pagamento): SituacaoFinanceira {
  if (!isNum(p.devido)) return "A INFORMAR";
  if (p.devido === 0) return "SEM COBRANÇA";
  const pago = p.pago || 0;
  return pago >= p.devido ? "PAGO" : pago > 0 ? "PARCIAL" : "PENDENTE";
}

export function saldo(p: Pagamento): number | null {
  return isNum(p.devido) ? Math.max(0, p.devido - (p.pago || 0)) : null;
}

export function soma<T>(lista: T[], f: (x: T) => number | null | undefined): number {
  return lista.reduce((a, x) => {
    const v = f(x);
    return a + (isNum(v) ? v : 0);
  }, 0);
}

/** Uma caixa conta como locação quando tem cliente e está/esteve locada. */
export function ehLocacao(c: Caixa | null | undefined): c is Caixa {
  return !!c && ["LOCADO", "RECOLHER", "RECOLHIDA"].includes(c.situacao) && !!String(c.cliente || "").trim();
}

export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function linkMapa(lat: number, lng: number): string {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${lat},${lng}`);
}

// ---------- CSV ----------
const celula = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== "number") s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};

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

export function baixarCSV(nome: string, linhas: unknown[][]) {
  baixarArquivo(nome, "\ufeff" + linhas.map((l) => l.map(celula).join(";")).join("\r\n"), "text/csv;charset=utf-8");
}

export function csvCaixas(caixas: Caixa[]) {
  baixarCSV(`paraiso-caixas-${hoje()}.csv`, [
    ["Caixa", "Entrega", "Prazo", "Situação", "Endereço", "Cliente", "Data pagamento", "Valor (R$)", "Dias até prazo", "Alerta", "Observações", "Latitude", "Longitude", "Precisão GPS (m)", "GPS registrado em"],
    ...caixas.map((c) => [
      c.codigo, c.entrega, c.prazo, c.situacao, c.endereco, c.cliente, c.data_pagamento, c.valor,
      ["LOCADO", "RECOLHER"].includes(c.situacao) ? diasAtePrazo(c) : null,
      alerta(c), c.obs, c.gps_lat, c.gps_lng, c.gps_precisao, c.gps_em,
    ]),
  ]);
}

export function csvPagamentos(pagamentos: Pagamento[]) {
  baixarCSV(`paraiso-financeiro-${hoje()}.csv`, [
    ["Cliente", "Quantidade", "Data pagamento", "A receber", "Pago", "Saldo", "Situação", "Observações"],
    ...pagamentos.map((p) => [p.cliente, p.quantidade, p.data_pagamento, p.devido, p.pago, saldo(p), situacaoFinanceira(p), p.obs]),
  ]);
}

// ---------- Relatório de movimento ----------
/** Uma locação (entrega → recolhimento) de uma caixa, atual ou arquivada. */
export interface Movimento {
  caixa: string;
  cliente: string;
  endereco: string | null;
  entrega: string | null;
  prazo: string | null;
  recolhida_em: string | null;
  situacao: string;
  valor: number | null;
  arquivada: boolean;
}

export type Dimensao = "cliente" | "caixa" | "endereco";

export interface GrupoMovimento {
  chave: string;
  nome: string;
  movimentos: Movimento[];
  naRua: number;
  recolhidas: number;
  valor: number;
}

export const chaveCaixa = (s: string) => normalizar(s).replace(/\s+/g, " ").trim();

export function movimentos(caixas: Caixa[], locacoes: Locacao[]): Movimento[] {
  const lista: Movimento[] = locacoes.map((l) => ({
    caixa: l.caixa_codigo,
    cliente: l.cliente,
    endereco: l.endereco,
    entrega: l.entrega,
    prazo: l.prazo,
    recolhida_em: l.recolhida_em ?? null,
    situacao: "RECOLHIDA",
    valor: l.valor,
    arquivada: true,
  }));
  for (const c of caixas.filter(ehLocacao))
    lista.push({
      caixa: c.codigo,
      cliente: c.cliente!,
      endereco: c.endereco,
      entrega: c.entrega,
      prazo: c.prazo,
      recolhida_em: c.recolhida_em ?? null,
      situacao: c.situacao,
      valor: c.valor,
      arquivada: false,
    });
  return lista.sort((a, b) => (b.entrega || "").localeCompare(a.entrega || ""));
}

/** Filtra pela data de entrega dentro do período (AAAA-MM-DD, inclusivo). */
export function noPeriodo(m: Movimento, de?: string, ate?: string): boolean {
  if (!de && !ate) return true;
  if (!m.entrega) return false;
  return (!de || m.entrega >= de) && (!ate || m.entrega <= ate);
}

export function agrupar(lista: Movimento[], dim: Dimensao): GrupoMovimento[] {
  const grupos = new Map<string, GrupoMovimento>();
  for (const m of lista) {
    const bruto = dim === "cliente" ? m.cliente : dim === "caixa" ? m.caixa : m.endereco || "";
    const chave = dim === "caixa" ? chaveCaixa(bruto) : chaveCliente(bruto);
    if (!chave) continue;
    if (!grupos.has(chave)) grupos.set(chave, { chave, nome: bruto.trim(), movimentos: [], naRua: 0, recolhidas: 0, valor: 0 });
    const g = grupos.get(chave)!;
    g.movimentos.push(m);
    if (m.situacao === "RECOLHIDA") g.recolhidas++;
    else g.naRua++;
    if (isNum(m.valor)) g.valor += m.valor;
  }
  return [...grupos.values()].sort((a, b) =>
    dim === "caixa"
      ? a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })
      : b.movimentos.length - a.movimentos.length || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/** Dias que a caixa ficou (ou está) com o cliente. */
export function diasComCliente(m: Movimento): number | null {
  if (!m.entrega) return null;
  const fim = m.recolhida_em ? m.recolhida_em.slice(0, 10) : m.situacao === "RECOLHIDA" ? null : hoje();
  if (!fim) return null;
  return Math.max(0, Math.round((Date.parse(fim + "T00:00:00Z") - Date.parse(m.entrega + "T00:00:00Z")) / 86400000));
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
export function nomeDoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const s = new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------- Busca rápida ----------
/** Número da caixa a partir do código ("caixa 059" → 59). */
export function numeroCaixa(codigo: string): number | null {
  const m = codigo.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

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
