"use client";

import { useCallback, useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { formatarDataHora } from "@/lib/utils";
import { Cabecalho, Modal, Painel, Vazio, btn, campo, useUI } from "./ui";
import { ClientesPage } from "./ClientesPage";
import { CampoSenha } from "./CampoSenha";
import { REGRAS_SENHA, validarSenha } from "@/lib/senha";

type Papel = "admin" | "operador";

interface Usuario {
  id: string;
  email: string;
  nome: string;
  papel: Papel;
  senha_temporaria: boolean;
  criado_em: string;
  ultimo_acesso: string | null;
}

interface Credencial {
  nome: string;
  email: string;
  senha: string;
  nova: boolean;
}

const PAPEL: Record<Papel, string> = { admin: "Administrador", operador: "Operador" };

export type SecaoConfig = "usuarios" | "clientes";

export function ConfiguracoesPage({ secao }: { secao: SecaoConfig }) {
  const { perfil, session, recarregarPerfil } = useStore();
  const admin = perfil?.papel === "admin";

  if (secao === "clientes") return <ClientesPage />;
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

/** Nova senha da própria conta do administrador (dentro do formulário de usuário). */
function MinhaSenha() {
  const { aviso } = useUI();
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const confere = confirmacao.length > 0 && senha === confirmacao;

  async function salvar() {
    setErro("");
    const problema = validarSenha(senha);
    if (problema) return setErro(problema);
    if (!confere) return setErro("As senhas não coincidem.");
    setSalvando(true);
    try {
      await api("/api/conta/senha", "POST", { senha });
      aviso("Sua senha foi alterada.");
      setAberto(false);
      setSenha("");
      setConfirmacao("");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  if (!aberto)
    return (
      <>
        <p className="mt-1 text-xs text-stone-600">Esta é a sua conta. Você pode definir uma nova senha aqui.</p>
        <button type="button" className={`${btn.secundario} mt-2 bg-white py-2`} onClick={() => setAberto(true)}>
          🔑 Definir nova senha
        </button>
      </>
    );

  return (
    <div className="mt-2 space-y-2">
      <CampoSenha visivel={mostrar} onAlternar={() => setMostrar((m) => !m)} value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Nova senha" autoComplete="new-password" autoFocus />
      <CampoSenha
        visivel={mostrar}
        onAlternar={() => setMostrar((m) => !m)}
        value={confirmacao}
        onChange={(e) => setConfirmacao(e.target.value)}
        placeholder="Confirmar nova senha"
        autoComplete="new-password"
      />
      <ul className="space-y-0.5 text-xs">
        {REGRAS_SENHA.map((r) => (
          <li key={r.id} className={r.ok(senha) ? "text-emerald-700" : "text-stone-500"}>
            {r.ok(senha) ? "✓" : "•"} {r.texto}
          </li>
        ))}
        {confirmacao.length > 0 && <li className={confere ? "text-emerald-700" : "text-red-700"}>{confere ? "✓ As senhas coincidem" : "As senhas não coincidem"}</li>}
      </ul>
      {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{erro}</p>}
      <div className="flex gap-2">
        <button type="button" className={`${btn.primario} py-2`} onClick={salvar} disabled={salvando || !!validarSenha(senha) || !confere}>
          {salvando ? "Salvando…" : "Salvar senha"}
        </button>
        <button type="button" className={`${btn.secundario} bg-white py-2`} onClick={() => setAberto(false)}>
          Cancelar
        </button>
      </div>
    </div>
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
      const { usuarios } = await api<{ usuarios: Usuario[] }>("/api/usuarios");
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

function UsuarioForm({
  usuario,
  ehVoce,
  onFechar,
  onSalvo,
}: {
  usuario?: Usuario;
  ehVoce: boolean;
  onFechar: () => void;
  onSalvo: (credencial?: Credencial) => Promise<void>;
}) {
  const { aviso, confirmar } = useUI();
  const [f, setF] = useState({ nome: usuario?.nome ?? "", email: usuario?.email ?? "", papel: usuario?.papel ?? ("operador" as Papel) });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setSalvando(true);
    try {
      if (usuario) {
        const mudancas: Record<string, string> = {};
        if (f.nome.trim() !== usuario.nome) mudancas.nome = f.nome;
        if (f.email.trim().toLowerCase() !== usuario.email) mudancas.email = f.email;
        if (f.papel !== usuario.papel) mudancas.papel = f.papel;
        if (Object.keys(mudancas).length) await api(`/api/usuarios/${usuario.id}`, "PATCH", mudancas);
        aviso("Usuário atualizado.");
        await onSalvo();
      } else {
        const r = await api<{ senhaTemporaria: string; email: string; nome: string }>("/api/usuarios", "POST", f);
        await onSalvo({ nome: r.nome, email: r.email, senha: r.senhaTemporaria, nova: true });
      }
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function novaSenha() {
    if (!usuario) return;
    if (!(await confirmar(`Gerar uma nova senha temporária para ${usuario.nome}? A senha atual deixa de funcionar e a pessoa terá que criar outra no próximo acesso.`, { confirmar: "Gerar senha" })))
      return;
    setSalvando(true);
    try {
      const r = await api<{ senhaTemporaria: string }>(`/api/usuarios/${usuario.id}/senha`, "POST");
      await onSalvo({ nome: usuario.nome, email: usuario.email, senha: r.senhaTemporaria, nova: false });
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!usuario) return;
    if (!(await confirmar(`Excluir o usuário ${usuario.nome} (${usuario.email})? A pessoa perde o acesso imediatamente. Esta ação não pode ser desfeita.`, { confirmar: "Excluir", perigo: true })))
      return;
    setSalvando(true);
    try {
      await api(`/api/usuarios/${usuario.id}`, "DELETE");
      aviso("Usuário excluído.");
      await onSalvo();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const rot = "flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900";
  return (
    <Modal aberto titulo={usuario ? "Editar usuário" : "Novo usuário"} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-3">
        <label className={rot}>
          Nome
          <input className={campo} value={f.nome} onChange={set("nome")} required maxLength={100} />
        </label>
        <label className={rot}>
          E-mail
          <input className={campo} type="email" value={f.email} onChange={set("email")} required autoCapitalize="none" autoComplete="off" />
        </label>
        <label className={rot}>
          Função
          <select className={campo} value={f.papel} onChange={set("papel")} disabled={ehVoce}>
            <option value="operador">Operador — usa o sistema no dia a dia</option>
            <option value="admin">Administrador — também gerencia usuários e exclusões</option>
          </select>
          {ehVoce && <span className="text-xs font-normal text-stone-500">Você não pode alterar a sua própria função.</span>}
        </label>

        <div className="rounded-2xl border border-mata-100 bg-mata-50/60 p-3">
          <div className="text-sm font-bold text-mata-900">Senha</div>
          {usuario ? (
            ehVoce ? (
              <MinhaSenha />
            ) : (
              <>
                <p className="mt-1 text-xs text-stone-600">
                  {usuario.senha_temporaria ? "Esta pessoa ainda não fez o primeiro acesso." : "Se a pessoa esqueceu a senha, gere uma nova senha temporária."}
                </p>
                <button type="button" className={`${btn.secundario} mt-2 bg-white py-2`} onClick={novaSenha} disabled={salvando}>
                  🔑 Gerar nova senha temporária
                </button>
              </>
            )
          ) : (
            <p className="mt-1 text-xs text-stone-600">
              Uma <strong>senha temporária</strong> será gerada automaticamente ao criar o usuário. No primeiro acesso, a pessoa cria a própria senha (mínimo de 8
              caracteres, com letras maiúsculas e minúsculas).
            </p>
          )}
        </div>

        {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

        <div className="flex flex-wrap gap-2 pt-1">
          {usuario && !ehVoce && (
            <button type="button" className={btn.perigo} onClick={excluir} disabled={salvando}>
              Excluir
            </button>
          )}
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
            Cancelar
          </button>
          <button className={`${btn.primario} flex-1 sm:flex-none`} disabled={salvando}>
            {salvando ? "Salvando…" : usuario ? "Salvar" : "Criar e gerar senha"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Mostra a senha temporária uma única vez, com opções para enviar ao usuário. */
function SenhaTemporaria({ credencial: c, onFechar }: { credencial: Credencial; onFechar: () => void }) {
  const { aviso } = useUI();
  const endereco = typeof window !== "undefined" ? window.location.origin : "";
  const mensagem =
    `Olá, ${c.nome}! ${c.nova ? "Seu acesso ao sistema Paraíso Entulho foi criado." : "Sua senha do sistema Paraíso Entulho foi redefinida."}\n\n` +
    `Endereço: ${endereco}\nE-mail: ${c.email}\nSenha temporária: ${c.senha}\n\n` +
    `No primeiro acesso você vai criar a sua própria senha.`;

  async function copiar(texto: string, rotulo: string) {
    try {
      await navigator.clipboard.writeText(texto);
      aviso(`${rotulo} copiad${rotulo === "Senha" ? "a" : "o"}.`);
    } catch {
      aviso("Não foi possível copiar. Selecione o texto manualmente.");
    }
  }

  return (
    <Modal aberto titulo={c.nova ? "Usuário criado" : "Nova senha temporária"} onFechar={onFechar}>
      <p className="text-sm text-stone-600">
        Envie os dados abaixo para <strong>{c.nome}</strong> em particular. Por segurança, esta senha <strong>não será mostrada novamente</strong>.
      </p>

      <div className="mt-4 rounded-2xl border border-mata-100 bg-mata-50 p-4">
        <div className="text-xs text-stone-500">E-mail</div>
        <div className="font-semibold [overflow-wrap:anywhere]">{c.email}</div>
        <div className="mt-3 text-xs text-stone-500">Senha temporária</div>
        <div className="flex items-center justify-between gap-2">
          <code className="min-w-0 select-all break-all text-2xl font-bold tracking-wider text-mata-900">{c.senha}</code>
          <button className={`${btn.secundario} bg-white py-2`} onClick={() => copiar(c.senha, "Senha")}>
            Copiar
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <a className={btn.primario} href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noopener noreferrer">
          Enviar pelo WhatsApp
        </a>
        {typeof navigator !== "undefined" && "share" in navigator ? (
          <button className={btn.secundario} onClick={() => navigator.share({ title: "Acesso Paraíso Entulho", text: mensagem }).catch(() => {})}>
            Compartilhar…
          </button>
        ) : (
          <button className={btn.secundario} onClick={() => copiar(mensagem, "Texto")}>
            Copiar mensagem
          </button>
        )}
      </div>

      <button className={`${btn.secundario} mt-4 w-full`} onClick={onFechar}>
        Concluir
      </button>
    </Modal>
  );
}
