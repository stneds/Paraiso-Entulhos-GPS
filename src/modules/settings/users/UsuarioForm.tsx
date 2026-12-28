"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Modal, btn, campo, useUI } from "@/components/ui";
import type { Credencial, Usuario } from "./tipos";
import { MinhaSenha } from "./MinhaSenha";
import type { Papel } from "@/lib/server/admin-server";

export function UsuarioForm({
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
  const [f, setF] = useState({
    nome: usuario?.nome ?? "",
    email: usuario?.email ?? "",
    papel: usuario?.papel ?? ("operador" as Papel),
  });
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
        if (Object.keys(mudancas).length) await api(`/api/users/${usuario.id}`, "PATCH", mudancas);
        aviso("Usuário atualizado.");
        await onSalvo();
      } else {
        const r = await api<{
          senhaTemporaria: string;
          email: string;
          nome: string;
        }>("/api/users", "POST", f);
        await onSalvo({
          nome: r.nome,
          email: r.email,
          senha: r.senhaTemporaria,
          nova: true,
        });
      }
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function novaSenha() {
    if (!usuario) return;
    if (
      !(await confirmar(`Gerar uma nova senha temporária para ${usuario.nome}? A senha atual deixa de funcionar e a pessoa terá que criar outra no próximo acesso.`, {
        confirmar: "Gerar senha",
      }))
    )
      return;
    setSalvando(true);
    try {
      const r = await api<{ senhaTemporaria: string }>(`/api/users/${usuario.id}/password`, "POST");
      await onSalvo({
        nome: usuario.nome,
        email: usuario.email,
        senha: r.senhaTemporaria,
        nova: false,
      });
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!usuario) return;
    if (
      !(await confirmar(`Excluir o usuário ${usuario.nome} (${usuario.email})? A pessoa perde o acesso imediatamente. Esta ação não pode ser desfeita.`, {
        confirmar: "Excluir",
        perigo: true,
      }))
    )
      return;
    setSalvando(true);
    try {
      await api(`/api/users/${usuario.id}`, "DELETE");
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
              Uma <strong>senha temporária</strong> será gerada automaticamente ao criar o usuário. No primeiro acesso, a pessoa cria a própria senha (mínimo de 8 caracteres, com
              letras maiúsculas e minúsculas).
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
