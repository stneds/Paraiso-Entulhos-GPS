"use client";

import type { ReactNode } from "react";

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
