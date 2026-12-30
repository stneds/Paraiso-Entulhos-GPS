"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { btn, useTravarRolagem } from "@/components/ui";

// ---------------------------------------------------------------------
// Avisos (toast) e confirmação
// ---------------------------------------------------------------------
interface UI {
  aviso(texto: string): void;
  confirmar(texto: ReactNode, opcoes?: { confirmar?: string; voltar?: string; perigo?: boolean }): Promise<boolean>;
}

const UICtx = createContext<UI | null>(null);

export const useUI = () => {
  const u = useContext(UICtx);
  if (!u) throw new Error("useUI fora do UIProvider");
  return u;
};

export function UIProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<string | null>(null);
  const [pergunta, setPergunta] = useState<{
    texto: ReactNode;
    confirmar: string;
    voltar: string;
    perigo: boolean;
  } | null>(null);
  const resolver = useRef<(v: boolean) => void>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const aviso = useCallback((texto: string) => {
    setToast(texto);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const confirmar = useCallback((texto: ReactNode, o: { confirmar?: string; voltar?: string; perigo?: boolean } = {}) => {
    setPergunta({
      texto,
      confirmar: o.confirmar ?? "Confirmar",
      voltar: o.voltar ?? "Cancelar",
      perigo: !!o.perigo,
    });
    return new Promise<boolean>((r) => (resolver.current = r));
  }, []);

  useTravarRolagem(!!pergunta);

  const responder = (v: boolean) => {
    resolver.current?.(v);
    setPergunta(null);
  };

  return (
    <UICtx.Provider value={{ aviso, confirmar }}>
      {children}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[70] mx-auto max-w-md rounded-2xl bg-mata-900 px-4 py-3 text-sm text-white shadow-xl lg:bottom-6"
        >
          {toast}
        </div>
      )}
      {pergunta && (
        <div className="fixed inset-0 z-[60] grid place-items-center overscroll-none bg-mata-950/50 p-4">
          <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <div className="text-[15px] leading-relaxed text-mata-950">{pergunta.texto}</div>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button className={btn.secundario} onClick={() => responder(false)}>
                {pergunta.voltar}
              </button>
              <button autoFocus className={pergunta.perigo ? btn.perigo : btn.primario} onClick={() => responder(true)}>
                {pergunta.confirmar}
              </button>
            </div>
          </div>
        </div>
      )}
    </UICtx.Provider>
  );
}
