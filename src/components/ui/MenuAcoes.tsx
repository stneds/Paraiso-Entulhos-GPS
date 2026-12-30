"use client";

import { useEffect, useRef, useState } from "react";

export interface AcaoMenu {
  rotulo: string;
  onClick: () => void;
  perigo?: boolean;
}

/** Botão "⋮" com as ações menos usadas de um cartão. Fecha ao tocar fora, com Esc ou ao escolher. */
export function MenuAcoes({ rotulo, acoes }: { rotulo: string; acoes: AcaoMenu[] }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    // Cartão no fim da tela: rola o suficiente para o menu não ficar atrás da barra inferior.
    lista.current?.scrollIntoView({ block: "nearest" });
    const fora = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  if (!acoes.length) return null;
  return (
    <div
      ref={raiz}
      className="nao-imprimir relative -mr-2 -mt-2 shrink-0"
      onBlur={(e) => {
        // No Safari o toque em botão não dá foco (relatedTarget nulo): só fecha se o foco foi mesmo para fora.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setAberto(false);
      }}
    >
      <button
        ref={botao}
        type="button"
        aria-label={rotulo}
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
        className={`grid size-11 place-items-center rounded-xl text-2xl font-bold leading-none text-stone-500 transition hover:bg-stone-100 ${aberto ? "bg-stone-100" : ""}`}
      >
        <span aria-hidden>⋮</span>
      </button>
      {aberto && (
        <div ref={lista} className="absolute right-0 top-full z-20 mt-1 min-w-52 scroll-mb-28 rounded-xl border border-stone-200 bg-white p-1 shadow-lg">
          {acoes.map((a) => (
            <button
              key={a.rotulo}
              type="button"
              onClick={() => {
                setAberto(false);
                a.onClick();
              }}
              className={`block min-h-11 w-full whitespace-nowrap rounded-lg px-3 text-left text-sm font-semibold transition ${a.perigo ? "text-red-700 hover:bg-red-50" : "text-stone-700 hover:bg-stone-100"}`}
            >
              {a.rotulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
