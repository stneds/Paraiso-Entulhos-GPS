import { autenticar, responderErro, supabaseAdmin, traduzirErroAuth, ErroHttp } from "@/lib/server/admin-server";
import { validarSenha } from "@/lib/senha";

/**
 * Define a senha da própria conta. Permitido só no primeiro acesso (senha temporária)
 * ou para administradores (em Configurações → Usuários). Operadores não trocam a senha
 * sozinhos: o administrador gera uma nova senha temporária.
 */
export async function POST(req: Request) {
  try {
    const eu = await autenticar(req);
    const { senha } = (await req.json().catch(() => ({}))) as { senha?: unknown };
    if (typeof senha !== "string") throw new ErroHttp(400, "Informe a nova senha.");
    const problema = validarSenha(senha);
    if (problema) throw new ErroHttp(400, problema);

    const db = supabaseAdmin();
    const { data: perfil, error: e0 } = await db.from("perfis").select("papel, trocar_senha").eq("user_id", eu.id).maybeSingle();
    if (e0) throw new ErroHttp(500, "Erro ao verificar o perfil no banco: " + e0.message);
    if (!perfil?.trocar_senha && perfil?.papel !== "admin") throw new ErroHttp(403, "Somente o administrador pode alterar senhas.");
    const { error } = await db.auth.admin.updateUserById(eu.id, { password: senha });
    if (error) throw new ErroHttp(400, traduzirErroAuth(error.message));
    const { error: e2 } = await db.from("perfis").update({ trocar_senha: false }).eq("user_id", eu.id);
    if (e2) throw new ErroHttp(500, e2.message);
    return Response.json({ ok: true });
  } catch (e) {
    return responderErro(e);
  }
}
