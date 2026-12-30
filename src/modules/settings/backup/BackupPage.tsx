"use client";

import { useState } from "react";
import { TABELAS_BACKUP, baixarBackup, type Contagem } from "@/lib/backup";
import { useStore } from "@/lib/store";
import { Cabecalho, Painel, btn, useUI } from "@/components/ui";

/** Configurações → Backup: cópia de segurança em JSON, só para o administrador. */
export function BackupPage() {
  const { perfil, session, pendentes } = useStore();
  const { aviso, confirmar } = useUI();
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState<{ nome: string; registros: Contagem } | null>(null);

  async function baixar() {
    setErro("");
    setFeito(null);
    if (!navigator.onLine || !session) return setErro("Conecte-se à internet para baixar o backup.");
    if (
      pendentes.length &&
      !(await confirmar(`Há ${pendentes.length} alteração(ões) deste aparelho ainda não enviada(s). Elas não entram no backup.`, {
        confirmar: "Baixar mesmo assim",
        voltar: "Voltar",
      }))
    )
      return;
    setGerando(true);
    try {
      setFeito(await baixarBackup(session.user.id));
      aviso("Backup baixado.");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setGerando(false);
    }
  }

  return (
    <>
      <Cabecalho titulo="Backup" descricao="Cópia de segurança de todos os dados do sistema." />
      <Painel>
        {perfil?.papel !== "admin" ? (
          <p className="text-sm text-stone-600">Somente o administrador pode baixar o backup.</p>
        ) : (
          <>
            <p className="text-sm text-stone-600">
              Baixa um arquivo com caixas, clientes, locações (também as canceladas), recebimentos, materiais, financeiro antigo e histórico. Precisa de internet.
            </p>
            {pendentes.length > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Há {pendentes.length} alteração(ões) deste aparelho ainda não enviada(s): elas não entram no backup.
              </p>
            )}
            <button className={`${btn.primario} mt-3`} disabled={gerando} onClick={baixar}>
              {gerando ? "Gerando…" : "Baixar backup (JSON)"}
            </button>
            {erro && (
              <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                {erro}
              </p>
            )}
            {feito && (
              <div className="mt-3 rounded-xl bg-mata-50 p-3 text-sm">
                <p className="break-all font-semibold text-mata-900">{feito.nome}</p>
                <ul className="mt-1 text-stone-600">
                  {TABELAS_BACKUP.map((t) => (
                    <li key={t.tabela} className="flex justify-between gap-3">
                      <span>{t.rotulo}</span>
                      <strong className="tabular-nums">{feito.registros[t.tabela]}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-3 text-xs text-stone-500">O arquivo tem dados de clientes e não é criptografado: guarde-o com cuidado.</p>
          </>
        )}
      </Painel>
    </>
  );
}
