import { exigirAdmin, responderErro, supabaseAdmin, traduzirErroAuth, validar, ErroHttp, type DadosUsuario } from "@/lib/server/admin-server";

async function contarAdmins() {
  const { count } = await supabaseAdmin().from("perfis").select("user_id", { count: "exact", head: true }).eq("papel", "admin");
  return count ?? 0;
}

/** Edita nome, e-mail e função. (Senha: ver /api/users/[id]/password.) */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const eu = await exigirAdmin(req);
    const { id } = await ctx.params;
    const d = validar((await req.json()) as DadosUsuario, false);
    const db = supabaseAdmin();

    if (d.papel === "operador") {
      const { data: atual } = await db.from("perfis").select("papel").eq("user_id", id).maybeSingle();
      if (atual?.papel === "admin") {
        if (id === eu.id) throw new ErroHttp(400, "Você não pode remover o seu próprio acesso de administrador.");
        if ((await contarAdmins()) <= 1) throw new ErroHttp(400, "É preciso manter pelo menos um administrador.");
      }
    }

    if (d.email || d.nome) {
      const { error } = await db.auth.admin.updateUserById(id, {
        ...(d.email ? { email: d.email, email_confirm: true } : {}),
        ...(d.nome ? { user_metadata: { nome: d.nome } } : {}),
      });
      if (error) throw new ErroHttp(400, traduzirErroAuth(error.message));
    }
    if (d.nome || d.papel) {
      const { error } = await db
        .from("perfis")
        .update({ ...(d.nome ? { nome: d.nome } : {}), ...(d.papel ? { papel: d.papel } : {}) })
        .eq("user_id", id);
      if (error) throw new ErroHttp(500, error.message);
    }
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}

/** Exclui a conta (o perfil é removido em cascata). */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const eu = await exigirAdmin(req);
    const { id } = await ctx.params;
    if (id === eu.id) throw new ErroHttp(400, "Você não pode excluir a sua própria conta.");
    const db = supabaseAdmin();
    const { data: alvo } = await db.from("perfis").select("papel").eq("user_id", id).maybeSingle();
    if (alvo?.papel === "admin" && (await contarAdmins()) <= 1) throw new ErroHttp(400, "É preciso manter pelo menos um administrador.");
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) throw new ErroHttp(400, error.message);
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
