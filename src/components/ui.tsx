"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

// ---------------------------------------------------------------------
// Etiquetas de situação
// ---------------------------------------------------------------------
const VERMELHO = ["VENCIDO", "PENDENTE", "RECOLHER", "INADIMPLENTE"];
const AMARELO = ["PENDÊNCIA", "PARCIAL", "SEM PRAZO", "VENCE HOJE", "A INFORMAR", "RECOLHIDA COM ATRASO"];
const VERDE = ["PAGO", "DISPONÍVEL", "RECOLHIDA", "NO PRAZO", "SEM COBRANÇA"];

export function Tag({ valor }: { valor: string }) {
  const cor = VERMELHO.includes(valor)
    ? "bg-red-100 text-red-800"
    : AMARELO.includes(valor)
      ? "bg-amber-100 text-amber-800"
      : VERDE.includes(valor)
        ? "bg-emerald-100 text-emerald-800"
        : valor === "LOCADO"
          ? "bg-sky-100 text-sky-800"
          : "bg-stone-100 text-stone-700";
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-bold tracking-wide ${cor}`}>{valor}</span>;
}

// ---------------------------------------------------------------------
// Indicadores (KPIs)
// ---------------------------------------------------------------------
export function Kpi({
  rotulo,
  valor,
  detalhe,
  tom = "normal",
  onClick,
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: string;
  tom?: "normal" | "vermelho" | "amarelo" | "verde";
  onClick?: () => void;
}) {
  const corNum = { normal: "text-mata-900", vermelho: "text-red-700", amarelo: "text-amber-700", verde: "text-emerald-700" }[tom];
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      className={`flex min-h-[100px] min-w-0 flex-col rounded-2xl border border-mata-100 bg-white p-4 text-left shadow-sm ${onClick ? "transition active:scale-[.98] hover:border-mata-300" : ""}`}
    >
      <span className="text-xs font-medium text-stone-500">{rotulo}</span>
      <span className={`mt-1 break-words text-2xl font-extrabold tabular-nums sm:text-3xl ${corNum}`}>{valor}</span>
      {detalhe && <span className="mt-auto pt-1 text-xs text-stone-500">{detalhe}</span>}
    </Comp>
  );
}

export function Painel({ titulo, children, className = "" }: { titulo?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-mata-100 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      {titulo && <h2 className="mb-3 text-base font-bold text-mata-900">{titulo}</h2>}
      {children}
    </section>
  );
}

export function Cabecalho({ titulo, descricao, children }: { titulo: string; descricao?: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold text-mata-900">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-stone-500">{descricao}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-mata-200 bg-white p-8 text-center text-sm text-stone-500">{children}</div>;
}

export const btn = {
  primario:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-mata-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-mata-800 active:scale-[.98] disabled:opacity-50",
  secundario:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-mata-50 px-4 py-2.5 text-sm font-semibold text-mata-900 ring-1 ring-mata-100 transition hover:bg-mata-100 active:scale-[.98] disabled:opacity-50",
  perigo:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 ring-1 ring-red-100 transition hover:bg-red-100 active:scale-[.98] disabled:opacity-50",
};

export const campo =
  "block w-full min-w-0 max-w-full rounded-xl border border-mata-200 bg-white px-3 py-2.5 text-base text-mata-950 outline-none transition focus:border-mata-500 focus:ring-4 focus:ring-mata-100";

// ---------------------------------------------------------------------
// Trava de rolagem da página enquanto há janelas abertas
// ---------------------------------------------------------------------
let travas = 0;
let posicaoSalva = 0;

/**
 * Impede que a página de fundo role enquanto uma janela está aberta.
 * Usa body "position: fixed" (o único jeito que funciona no Safari do iPhone)
 * e um contador, para janelas abertas uma sobre a outra (ex.: confirmação sobre um modal).
 */
export function useTravarRolagem(ativo: boolean) {
  useEffect(() => {
    if (!ativo) return;
    if (travas++ === 0) {
      posicaoSalva = window.scrollY;
      const b = document.body.style;
      const larguraBarra = window.innerWidth - document.documentElement.clientWidth;
      b.position = "fixed";
      b.top = `-${posicaoSalva}px`;
      b.left = "0";
      b.right = "0";
      b.width = "100%";
      b.overflow = "hidden";
      if (larguraBarra > 0) b.paddingRight = `${larguraBarra}px`; // evita a página "pular" no computador
      document.documentElement.style.overscrollBehavior = "none";
    }
    return () => {
      if (--travas === 0) {
        const b = document.body.style;
        b.position = b.top = b.left = b.right = b.width = b.overflow = b.paddingRight = "";
        document.documentElement.style.overscrollBehavior = "";
        window.scrollTo(0, posicaoSalva);
      }
    };
  }, [ativo]);
}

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
      <div role="dialog" aria-modal="true" aria-label={titulo} className="animar-folha flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:max-w-xl sm:rounded-3xl">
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

// ---------------------------------------------------------------------
// Avisos (toast) e confirmação
// ---------------------------------------------------------------------
interface UI {
  aviso(texto: string): void;
  confirmar(texto: string, opcoes?: { confirmar?: string; perigo?: boolean }): Promise<boolean>;
}
const UICtx = createContext<UI | null>(null);
export const useUI = () => {
  const u = useContext(UICtx);
  if (!u) throw new Error("useUI fora do UIProvider");
  return u;
};

export function UIProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<string | null>(null);
  const [pergunta, setPergunta] = useState<{ texto: string; confirmar: string; perigo: boolean } | null>(null);
  const resolver = useRef<(v: boolean) => void>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const aviso = useCallback((texto: string) => {
    setToast(texto);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const confirmar = useCallback((texto: string, o: { confirmar?: string; perigo?: boolean } = {}) => {
    setPergunta({ texto, confirmar: o.confirmar ?? "Confirmar", perigo: !!o.perigo });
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
        <div role="status" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[70] mx-auto max-w-md rounded-2xl bg-mata-900 px-4 py-3 text-sm text-white shadow-xl lg:bottom-6">
          {toast}
        </div>
      )}
      {pergunta && (
        <div className="fixed inset-0 z-[60] grid place-items-center overscroll-none bg-mata-950/50 p-4">
          <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <p className="text-[15px] leading-relaxed text-mata-950">{pergunta.texto}</p>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button className={btn.secundario} onClick={() => responder(false)}>
                Cancelar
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
