import { exigirAdmin, responderErro, supabaseAdmin, traduzirErroAuth, validar, ErroHttp, type DadosUsuario } from "@/lib/server/admin-server";
import { gerarSenhaTemporaria } from "@/lib/senha";

/** Lista as contas com nome, função e se ainda usam senha temporária. */
export async function GET(req: Request) {
  try {
    await exigirAdmin(req);
    const db = supabaseAdmin();
    const [{ data: lista, error }, { data: perfis }] = await Promise.all([
      db.auth.admin.listUsers({ page: 1, perPage: 200 }),
      db.from("perfis").select("user_id, nome, papel, trocar_senha"),
    ]);
    if (error) throw new ErroHttp(500, error.message);
    const porId = new Map((perfis ?? []).map((p) => [p.user_id, p]));
    const usuarios = lista.users
      .map((u) => ({
        id: u.id,
        email: u.email ?? "",
        nome: porId.get(u.id)?.nome ?? u.email?.split("@")[0] ?? "",
        papel: porId.get(u.id)?.papel ?? "operador",
        senha_temporaria: porId.get(u.id)?.trocar_senha ?? false,
        criado_em: u.created_at,
        ultimo_acesso: u.last_sign_in_at ?? null,
      }))
      .sort((a, b) => (a.papel === b.papel ? a.nome.localeCompare(b.nome, "pt-BR") : a.papel === "admin" ? -1 : 1));
    return Response.json({ usuarios });
  } catch (e) {
    return responderErro(e);
  }
}

/** Cria a conta com uma senha temporária gerada no servidor (troca obrigatória no 1º login). */
export async function POST(req: Request) {
  try {
    await exigirAdmin(req);
    const d = validar((await req.json()) as DadosUsuario, true);
    const db = supabaseAdmin();
    const senhaTemporaria = gerarSenhaTemporaria();
    const { data, error } = await db.auth.admin.createUser({
      email: d.email,
      password: senhaTemporaria,
      email_confirm: true,
      user_metadata: { nome: d.nome },
    });
    if (error || !data.user) throw new ErroHttp(400, traduzirErroAuth(error?.message ?? "Não foi possível criar a conta."));
    const { error: e2 } = await db
      .from("perfis")
      .upsert({ user_id: data.user.id, nome: d.nome, papel: d.papel ?? "operador", trocar_senha: true }, { onConflict: "user_id" });
    if (e2) {
      await db.auth.admin.deleteUser(data.user.id);
      throw new ErroHttp(500, e2.message);
    }
    return Response.json({ id: data.user.id, email: d.email, nome: d.nome, senhaTemporaria }, { status: 201 });
  } catch (e) {
    return responderErro(e);
  }
}
