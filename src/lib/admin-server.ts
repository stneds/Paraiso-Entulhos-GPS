// Somente servidor: usa a chave secreta do Supabase (nunca enviada ao navegador).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export class ErroHttp extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let admin: SupabaseClient | null = null;

export function supabaseAdmin(): SupabaseClient {
  if (!admin) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!url || !secret)
      throw new ErroHttp(500, "Configure SUPABASE_SECRET_KEY no .env.local (Supabase → Project Settings → API Keys → Secret keys) e reinicie o servidor.");
    admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return admin;
}

/** Confere o token enviado pelo app (qualquer conta logada). */
export async function autenticar(req: Request): Promise<{ id: string; email?: string }> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new ErroHttp(401, "Sessão encerrada. Entre novamente.");
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  if (error || !data.user) throw new ErroHttp(401, "Sessão encerrada. Entre novamente.");
  return { id: data.user.id, email: data.user.email };
}

/** Exige conta administradora que já tenha definido a própria senha. */
export async function exigirAdmin(req: Request): Promise<{ id: string; email?: string }> {
  const eu = await autenticar(req);
  const { data: perfil, error } = await supabaseAdmin().from("perfis").select("papel, trocar_senha").eq("user_id", eu.id).maybeSingle();
  if (error) throw new ErroHttp(500, "Erro ao verificar o perfil no banco: " + error.message);
  if (perfil?.papel !== "admin" || perfil.trocar_senha) throw new ErroHttp(403, "Acesso restrito ao administrador.");
  return eu;
}

export function responderErro(e: unknown) {
  if (e instanceof ErroHttp) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Erro inesperado no servidor." }, { status: 500 });
}

export function traduzirErroAuth(msg: string): string {
  if (/already (been )?registered|already exists/i.test(msg)) return "Já existe uma conta com esse e-mail.";
  if (/password/i.test(msg)) return "Senha recusada pelo servidor. Tente outra senha.";
  if (/email/i.test(msg)) return "E-mail inválido.";
  return msg;
}

export type Papel = "admin" | "operador";

export interface DadosUsuario {
  nome?: string;
  email?: string;
  papel?: Papel;
}

export function validar(d: DadosUsuario, novo: boolean): DadosUsuario {
  const out: DadosUsuario = {};
  if (d.nome !== undefined) {
    const nome = String(d.nome).trim();
    if (!nome || nome.length > 100) throw new ErroHttp(400, "Informe um nome de até 100 caracteres.");
    out.nome = nome;
  }
  if (d.email !== undefined) {
    const email = String(d.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroHttp(400, "E-mail inválido.");
    out.email = email;
  }
  if (d.papel !== undefined) {
    if (!["admin", "operador"].includes(d.papel)) throw new ErroHttp(400, "Função inválida.");
    out.papel = d.papel;
  }
  if (novo && (!out.nome || !out.email)) throw new ErroHttp(400, "Nome e e-mail são obrigatórios.");
  return out;
}
