"use client";

import { useCallback, useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { formatarDataHora } from "@/lib/utils";
import { Cabecalho, Painel, Vazio, btn } from "@/components/ui";
import { type Credencial, PAPEL, type Usuario } from "./tipos";
import { SenhaTemporaria } from "./SenhaTemporaria";
import { UsuarioForm } from "./UsuarioForm";

/** Configurações → Usuários: só o administrador gerencia contas e senhas. */
export function UsuariosPage() {
  const { perfil, session, recarregarPerfil } = useStore();
  const admin = perfil?.papel === "admin";

  return (
    <>
      <Cabecalho titulo="Usuários" descricao="Quem acessa o sistema e com qual função." />
      {admin ? (
        <Usuarios meuId={session?.user.id} aoAlterarMinhaConta={recarregarPerfil} />
      ) : (
        <Painel>
          <p className="text-sm text-stone-600">Somente o administrador pode criar, editar ou excluir usuários.</p>
        </Painel>
      )}
    </>
  );
}

function Avatar({ nome }: { nome: string }) {
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return <div className="grid size-11 shrink-0 place-items-center rounded-full bg-mata-100 text-sm font-bold text-mata-800">{iniciais || "?"}</div>;
}

function Usuarios({ meuId, aoAlterarMinhaConta }: { meuId?: string; aoAlterarMinhaConta: () => Promise<void> }) {
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<{ usuario?: Usuario } | null>(null);
  const [credencial, setCredencial] = useState<Credencial | null>(null);

  const carregar = useCallback(async () => {
    try {
      const { usuarios } = await api<{ usuarios: Usuario[] }>("/api/users");
      setLista(usuarios);
      setErro("");
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial da lista no servidor
    carregar();
  }, [carregar]);

  return (
    <Painel>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs text-stone-500">Administradores também gerenciam usuários e podem excluir registros.</p>
        </div>
        <button className={btn.primario} onClick={() => setForm({})}>
          + Novo usuário
        </button>
      </div>

      {erro && <p className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

      {lista === null && !erro ? (
        <p className="py-6 text-center text-sm text-stone-500">Carregando usuários…</p>
      ) : lista && lista.length === 0 ? (
        <Vazio>Nenhum usuário.</Vazio>
      ) : (
        <ul className="divide-y divide-stone-100">
          {(lista ?? []).map((u) => (
            <li key={u.id}>
              <button onClick={() => setForm({ usuario: u })} className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-mata-50/60">
                <Avatar nome={u.nome} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-semibold">{u.nome}</span>
                    {u.id === meuId && <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-600">VOCÊ</span>}
                    {u.senha_temporaria && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">AGUARDANDO 1º ACESSO</span>}
                  </div>
                  <div className="truncate text-sm text-stone-500">{u.email}</div>
                  <div className="text-[11px] text-stone-400">Último acesso: {u.ultimo_acesso ? formatarDataHora(u.ultimo_acesso) : "nunca"}</div>
                </div>
                <span className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${u.papel === "admin" ? "bg-ouro/30 text-amber-900" : "bg-sky-100 text-sky-800"}`}>
                  {PAPEL[u.papel].toUpperCase()}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <UsuarioForm
          usuario={form.usuario}
          ehVoce={form.usuario?.id === meuId}
          onFechar={() => setForm(null)}
          onSalvo={async (cred) => {
            const eraEu = form.usuario?.id === meuId;
            setForm(null);
            if (cred) setCredencial(cred);
            await carregar();
            if (eraEu) await aoAlterarMinhaConta();
          }}
        />
      )}

      {credencial && <SenhaTemporaria credencial={credencial} onFechar={() => setCredencial(null)} />}
    </Painel>
  );
}
