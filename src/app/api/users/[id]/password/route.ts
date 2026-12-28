import { exigirAdmin, responderErro, supabaseAdmin, traduzirErroAuth, ErroHttp } from "@/lib/server/admin-server";
import { gerarSenhaTemporaria } from "@/lib/senha";

/** Administrador gera uma nova senha temporária (ex.: o usuário esqueceu a senha). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const eu = await exigirAdmin(req);
    const { id } = await ctx.params;
    if (id === eu.id) throw new ErroHttp(400, "Para a sua própria conta, defina a nova senha no formulário do usuário.");
    const db = supabaseAdmin();
    const senhaTemporaria = gerarSenhaTemporaria();
    const { error } = await db.auth.admin.updateUserById(id, { password: senhaTemporaria });
    if (error) throw new ErroHttp(400, traduzirErroAuth(error.message));
    const { error: e2 } = await db.from("perfis").update({ trocar_senha: true }).eq("user_id", id);
    if (e2) throw new ErroHttp(500, e2.message);
    // Com trocar_senha = true o banco (RLS) bloqueia os dados até a pessoa definir uma nova senha.
    return Response.json({ senhaTemporaria });
  } catch (e) {
    return responderErro(e);
  }
}
