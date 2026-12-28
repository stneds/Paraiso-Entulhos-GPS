export type Papel = "admin" | "operador";

export interface Usuario {
  id: string;
  email: string;
  nome: string;
  papel: Papel;
  senha_temporaria: boolean;
  criado_em: string;
  ultimo_acesso: string | null;
}

export interface Credencial {
  nome: string;
  email: string;
  senha: string;
  nova: boolean;
}

export const PAPEL: Record<Papel, string> = {
  admin: "Administrador",
  operador: "Operador",
};
