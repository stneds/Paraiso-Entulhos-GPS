// Regras de senha compartilhadas entre o app e o servidor.

export const REGRAS_SENHA = [
  { id: "tamanho", texto: "Pelo menos 8 caracteres", ok: (s: string) => s.length >= 8 },
  { id: "minuscula", texto: "Uma letra minúscula", ok: (s: string) => /[a-z]/.test(s) },
  { id: "maiuscula", texto: "Uma letra maiúscula", ok: (s: string) => /[A-Z]/.test(s) },
] as const;

/** Retorna a mensagem de erro, ou null se a senha atende às regras. */
export function validarSenha(s: string): string | null {
  if (s.length > 72) return "A senha pode ter no máximo 72 caracteres.";
  const faltando = REGRAS_SENHA.filter((r) => !r.ok(s));
  return faltando.length ? "A senha precisa ter: " + faltando.map((r) => r.texto.toLowerCase()).join(", ") + "." : null;
}

/**
 * Senha temporária fácil de ditar/digitar no celular: sem caracteres ambíguos (0/O, 1/l/I),
 * com maiúsculas, minúsculas e números. Ex.: "Kp7m-Qx4r".
 */
export function gerarSenhaTemporaria(): string {
  const mai = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const min = "abcdefghijkmnpqrstuvwxyz";
  const num = "23456789";
  const sorteio = (conj: string) => {
    const v = new Uint32Array(1);
    crypto.getRandomValues(v);
    return conj[v[0] % conj.length];
  };
  const bloco = () => sorteio(mai) + sorteio(min) + sorteio(num) + sorteio(min);
  return `${bloco()}-${bloco()}`;
}
