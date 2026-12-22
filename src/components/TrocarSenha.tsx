"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { REGRAS_SENHA, validarSenha } from "@/lib/senha";
import { Modal, btn, useUI } from "./ui";
import { LogoComNome } from "./Logo";
import { CampoSenha } from "./CampoSenha";

/**
 * Definição de nova senha.
 * - primeiroAcesso: tela cheia obrigatória após entrar com senha temporária.
 * - caso contrário: janela "Alterar minha senha".
 */
export function TrocarSenha({ primeiroAcesso = false, onFechar }: { primeiroAcesso?: boolean; onFechar?: () => void }) {
  const { perfil, session, recarregarPerfil, sincronizar, sair } = useStore();
  const { aviso } = useUI();
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const confere = confirmacao.length > 0 && senha === confirmacao;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const problema = validarSenha(senha);
    if (problema) return setErro(problema);
    if (senha !== confirmacao) return setErro("As senhas não coincidem.");
    setSalvando(true);
    try {
      await api("/api/conta/senha", "POST", { senha });
      await recarregarPerfil();
      await sincronizar();
      aviso("Senha definida com sucesso.");
      onFechar?.();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const formulario = (
    <form onSubmit={salvar} className="space-y-4">
      <label className="block space-y-1.5 text-sm font-semibold text-mata-900">
        <span>Nova senha</span>
        <CampoSenha visivel={mostrar} onAlternar={() => setMostrar((m) => !m)} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" autoFocus required />
      </label>

      <ul className="space-y-1.5 rounded-2xl bg-stone-50 p-3 text-sm">
        {REGRAS_SENHA.map((r) => {
          const ok = r.ok(senha);
          return (
            <li key={r.id} className={`flex items-center gap-2 ${ok ? "text-emerald-700" : "text-stone-500"}`}>
              <span className={`grid size-5 place-items-center rounded-full text-[11px] font-bold ${ok ? "bg-emerald-100" : "bg-stone-200"}`}>{ok ? "✓" : ""}</span>
              {r.texto}
            </li>
          );
        })}
      </ul>

      <label className="block space-y-1.5 text-sm font-semibold text-mata-900">
        <span>Confirmar nova senha</span>
        <CampoSenha visivel={mostrar} onAlternar={() => setMostrar((m) => !m)} value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete="new-password" required />
        {confirmacao.length > 0 && (
          <span className={`text-xs font-normal ${confere ? "text-emerald-700" : "text-red-700"}`}>{confere ? "As senhas coincidem." : "As senhas não coincidem."}</span>
        )}
      </label>

      {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

      <button className={`${btn.primario} w-full py-3`} disabled={salvando || !!validarSenha(senha) || !confere}>
        {salvando ? "Salvando…" : "Salvar nova senha"}
      </button>
    </form>
  );

  if (!primeiroAcesso) {
    return (
      <Modal aberto titulo="Alterar minha senha" onFechar={() => onFechar?.()}>
        {formulario}
      </Modal>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-mata-900 px-5 pt-[max(3rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center pb-16">
        <div className="mb-6">
          <LogoComNome subtitulo="Primeiro acesso" />
        </div>
        <div className="rounded-3xl bg-white p-6 shadow-2xl">
          <h1 className="text-xl font-bold text-mata-900">Crie a sua senha</h1>
          <p className="mb-5 mt-1 text-sm text-stone-600 [overflow-wrap:anywhere]">
            Olá, {perfil?.nome}! Você entrou com uma senha temporária. Para continuar, defina uma senha pessoal para <strong>{session?.user.email}</strong>.
          </p>
          {formulario}
          <button
            type="button"
            className="mt-3 w-full text-center text-xs font-semibold text-stone-500 hover:text-stone-700"
            onClick={() => sair().catch((e: Error) => aviso(e.message))}
          >
            Sair e entrar com outra conta
          </button>
        </div>
      </div>
    </div>
  );
}
