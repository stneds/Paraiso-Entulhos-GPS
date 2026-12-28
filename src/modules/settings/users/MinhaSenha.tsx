"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { btn, useUI } from "@/components/ui";
import { CampoSenha } from "@/components/forms/CampoSenha";
import { REGRAS_SENHA, validarSenha } from "@/lib/senha";

/** Nova senha da própria conta do administrador (dentro do formulário de usuário). */
export function MinhaSenha() {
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
      await api("/api/account/password", "POST", { senha });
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
      <CampoSenha
        visivel={mostrar}
        onAlternar={() => setMostrar((m) => !m)}
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        placeholder="Nova senha"
        autoComplete="new-password"
        autoFocus
      />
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
