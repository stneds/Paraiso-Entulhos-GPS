import { autenticar, responderErro, supabaseAdmin, traduzirErroAuth, ErroHttp } from "@/lib/admin-server";
import { validarSenha } from "@/lib/senha";

/** O próprio usuário define a sua senha (obrigatório após senha temporária). */
export async function POST(req: Request) {
  try {
    const eu = await autenticar(req);
    const { senha } = (await req.json().catch(() => ({}))) as { senha?: unknown };
    if (typeof senha !== "string") throw new ErroHttp(400, "Informe a nova senha.");
    const problema = validarSenha(senha);
    if (problema) throw new ErroHttp(400, problema);

    const db = supabaseAdmin();
    const { error } = await db.auth.admin.updateUserById(eu.id, { password: senha });
    if (error) throw new ErroHttp(400, traduzirErroAuth(error.message));
    const { error: e2 } = await db.from("perfis").update({ trocar_senha: false }).eq("user_id", eu.id);
    if (e2) throw new ErroHttp(500, e2.message);
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
