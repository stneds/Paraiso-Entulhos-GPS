import { supabase } from "@/lib/supabase";

/** Chama as rotas /api do servidor com o token da sessão atual. */
export async function api<T>(caminho: string, metodo = "GET", corpo?: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  if (!data.session) throw new Error("Sessão encerrada. Entre novamente.");
  let res: Response;
  try {
    res = await fetch(caminho, {
      method: metodo,
      headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
      body: corpo ? JSON.stringify(corpo) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new Error("Sem conexão. Esta operação precisa de internet.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Não foi possível completar a operação.");
  return json as T;
}
