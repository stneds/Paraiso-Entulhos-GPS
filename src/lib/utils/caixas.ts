// Regras das caixas: prazo, alerta, código e busca.
import type { Alerta, Caixa, CaixaRow, Locacao, TipoLocacao } from "@/lib/types";
import { hoje } from "./datas";
import { normalizar } from "./texto";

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

/** No pátio, pronta para sair. */
export const estaDisponivel = (c: Pick<CaixaRow, "situacao" | "locacao_id">) => c.situacao === "DISPONÍVEL" && !c.locacao_id;

/** Só caixa com locação ativa, na rua, pode ser trocada. */
export const podeTrocar = (c: Pick<CaixaRow, "situacao" | "locacao_id">) => !!c.locacao_id && (c.situacao === "LOCADO" || c.situacao === "RECOLHER");

export const ROTULO_TIPO: Record<TipoLocacao, string> = { locacao: "Locação", troca_mesma: "Troca (mesma caixa)", troca_outra: "Troca (outra caixa)" };

export const ehTroca = (l: Pick<Locacao, "tipo"> | null | undefined) => l?.tipo === "troca_mesma" || l?.tipo === "troca_outra";

export function linkMapa(lat: number, lng: number): string {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${lat},${lng}`);
}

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
