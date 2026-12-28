// Números, texto e identificadores.

export function dinheiro(v: number | null | undefined): string {
  return v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Remove acentos e padroniza para comparação/busca. */
export function normalizar(v: unknown): string {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

export const chaveCliente = (s: string | null | undefined) => normalizar(s).trim().replace(/\s+/g, " ");

export function soma<T>(lista: T[], f: (x: T) => number | null | undefined): number {
  return lista.reduce((a, x) => {
    const v = f(x);
    return a + (isNum(v) ? v : 0);
  }, 0);
}

export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export const soDigitos = (s: string) => s.replace(/\D/g, "");
