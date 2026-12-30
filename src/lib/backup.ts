// Cópia de segurança: lê todas as tabelas de dados direto do servidor e baixa um JSON.
import { supabase } from "@/lib/supabase";

/**
 * Tabelas da cópia. As que apontam para outras vêm antes: se alguém lançar algo durante a leitura,
 * o registro de que elas dependem ainda entra no arquivo.
 */
export const TABELAS_BACKUP = [
  { tabela: "recebimentos", rotulo: "Recebimentos" },
  { tabela: "locacao_materiais", rotulo: "Materiais das locações" },
  { tabela: "locacoes", rotulo: "Locações (com as canceladas)" },
  { tabela: "caixas", rotulo: "Caixas" },
  { tabela: "clientes", rotulo: "Clientes" },
  { tabela: "materiais", rotulo: "Materiais" },
  { tabela: "pagamentos", rotulo: "Financeiro antigo (planilha)" },
  { tabela: "historico", rotulo: "Histórico" },
] as const;

type Linha = { id: string | number };
export type Contagem = Record<string, number>;

const PAGINA = 1000;

/** Lê a tabela inteira. Só para na página vazia, então vale também se o servidor limitar a menos de 1.000 por vez. */
async function lerTabela(tabela: string, rotulo: string): Promise<Linha[]> {
  const linhas: Linha[] = [];
  let esperado = 0;
  for (;;) {
    const primeira = linhas.length === 0;
    let q = supabase()
      .from(tabela)
      .select("*", primeira ? { count: "exact" } : undefined)
      .order("id")
      .limit(PAGINA);
    if (!primeira) q = q.gt("id", linhas[linhas.length - 1].id);
    const { data, error, count } = await q;
    if (error) throw new Error(`Não foi possível ler “${rotulo}” (${error.message}). O backup não foi baixado.`);
    if (primeira) {
      if (count == null) throw new Error(`Não foi possível conferir “${rotulo}”. O backup não foi baixado.`);
      esperado = count;
    }
    if (!data.length) break;
    linhas.push(...(data as Linha[]));
  }
  if (linhas.length < esperado) throw new Error(`“${rotulo}” veio incompleta (${linhas.length} de ${esperado}). O backup não foi baixado; tente de novo.`);
  return linhas;
}

/** Confere no servidor que a conta é de administrador: com a sessão vencida, as tabelas viriam vazias. */
async function conferirAdmin(userId: string) {
  const { data, error } = await supabase().from("perfis").select("papel, trocar_senha").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`Não foi possível falar com o servidor (${error.message}). O backup não foi baixado.`);
  if (data?.papel !== "admin" || data.trocar_senha) throw new Error("Somente o administrador pode baixar o backup.");
}

/** "paraiso-backup-2026-12-29_22-56-10.json", no horário de Teresina. */
const nomeBackup = (d: Date) => `paraiso-backup-${d.toLocaleString("sv-SE", { timeZone: "America/Fortaleza" }).replace(" ", "_").replaceAll(":", "-")}.json`;

/** Lê tudo e só então baixa: se alguma tabela falhar, lança o erro e nenhum arquivo é gerado. */
export async function baixarBackup(userId: string): Promise<{ nome: string; registros: Contagem }> {
  await conferirAdmin(userId);
  const agora = new Date();
  const dados: Record<string, Linha[]> = {};
  const registros: Contagem = {};
  for (const { tabela, rotulo } of TABELAS_BACKUP) {
    dados[tabela] = await lerTabela(tabela, rotulo);
    registros[tabela] = dados[tabela].length;
  }

  const nome = nomeBackup(agora);
  const url = URL.createObjectURL(new Blob([JSON.stringify({ gerado_em: agora.toISOString(), registros, ...dados }, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { nome, registros };
}
