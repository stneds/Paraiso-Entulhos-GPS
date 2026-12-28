"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useTravarRolagem } from "@/components/ui";

// ---------------------------------------------------------------------
// Janela modal (folha inferior no celular, centralizada no computador)
// ---------------------------------------------------------------------
export function Modal({ aberto, titulo, onFechar, children }: { aberto: boolean; titulo: string; onFechar: () => void; children: ReactNode }) {
  useTravarRolagem(aberto);
  const fecharRef = useRef(onFechar);
  useEffect(() => {
    fecharRef.current = onFechar;
  }, [onFechar]);
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && fecharRef.current();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [aberto]);
  if (!aberto) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-none bg-mata-950/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onFechar()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className="animar-folha flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:max-w-xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-mata-100 px-5 py-4">
          <h2 className="text-lg font-bold text-mata-900">{titulo}</h2>
          <button onClick={onFechar} aria-label="Fechar" className="grid size-9 place-items-center rounded-full bg-mata-50 text-mata-900 hover:bg-mata-100">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
