"use client";

import { Modal, btn, useUI } from "@/components/ui";
import type { Credencial } from "./tipos";

/** Mostra a senha temporária uma única vez, com opções para enviar ao usuário. */
export function SenhaTemporaria({ credencial: c, onFechar }: { credencial: Credencial; onFechar: () => void }) {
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
