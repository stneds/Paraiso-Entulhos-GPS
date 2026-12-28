// CPF/CNPJ, telefone, e-mail e WhatsApp.
import { soDigitos } from "./texto";

export function formatarDocumento(v: string): string {
  const d = soDigitos(v).slice(0, 14);
  if (d.length <= 11)
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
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
