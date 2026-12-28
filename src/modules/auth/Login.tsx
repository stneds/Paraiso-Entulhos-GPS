"use client";

import { useState } from "react";
import { SESSAO_EXPIRADA_KEY, useStore } from "@/lib/store";
import { btn, campo } from "@/components/ui";
import { Logo } from "@/components/brand/Logo";
import { CampoSenha } from "@/components/forms/CampoSenha";

// ---------------------------------------------------------------------
export function Login() {
  const { entrar } = useStore();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  // Só é desenhado no navegador (depois de "pronto"), então pode ler o localStorage aqui.
  const [expirou] = useState(() => typeof window !== "undefined" && localStorage.getItem(SESSAO_EXPIRADA_KEY) === "1");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      await entrar(email, senha);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-mata-900 px-5 pt-[max(3rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center pb-16">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo className="size-28" />
          <div className="mt-3 text-3xl font-extrabold tracking-wide text-[#f4efe3]">PARAÍSO</div>
          <div className="mt-1 text-sm font-bold tracking-[0.42em] text-ouro">ENTULHO</div>
        </div>
        <form onSubmit={enviar} className="space-y-4 rounded-3xl bg-white p-6 shadow-2xl">
          <h1 className="text-xl font-bold text-mata-900">Entrar</h1>
          {expirou && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Sua sessão expirou às 23:59. Por segurança, entre novamente a cada dia.</p>}
          <label className="block space-y-1.5 text-sm font-semibold text-mata-900">
            <span>E-mail</span>
            <input className={campo} type="email" required autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-1.5 text-sm font-semibold text-mata-900">
            <span>Senha</span>
            <CampoSenha required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
          <button className={`${btn.primario} w-full py-3`} disabled={enviando}>
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}
