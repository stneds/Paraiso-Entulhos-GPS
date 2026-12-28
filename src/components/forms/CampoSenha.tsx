"use client";

import { useState } from "react";
import { campo } from "@/components/ui";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Controle externo (ex.: mostrar/ocultar dois campos juntos). */
  visivel?: boolean;
  onAlternar?: () => void;
};

/** Campo de senha com botão de olho para mostrar/ocultar. */
export function CampoSenha({ visivel, onAlternar, className = "", ...props }: Props) {
  const [interno, setInterno] = useState(false);
  const mostrar = visivel ?? interno;
  const alternar = onAlternar ?? (() => setInterno((v) => !v));

  return (
    <div className="relative">
      <input {...props} type={mostrar ? "text" : "password"} className={`${campo} pr-12 ${className}`} />
      <button
        type="button"
        onClick={alternar}
        aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"}
        aria-pressed={mostrar}
        title={mostrar ? "Ocultar senha" : "Mostrar senha"}
        className="absolute inset-y-0 right-1 my-auto grid size-10 place-items-center rounded-lg text-stone-500 transition hover:bg-mata-50 hover:text-mata-800"
      >
        {mostrar ? <OlhoFechado /> : <Olho />}
      </button>
    </div>
  );
}

function Olho() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function OlhoFechado() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.9 3.9" />
      <path d="M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m2 2 20 20" />
    </svg>
  );
}
