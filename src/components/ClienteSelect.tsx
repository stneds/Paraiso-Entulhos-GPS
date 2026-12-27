"use client";

import { useId, useMemo, useRef, useState } from "react";
import type { Cliente } from "@/lib/types";
import { normalizar } from "@/lib/utils";
import { campo } from "./ui";

/**
 * Escolha do cliente: abre a lista ao tocar e filtra conforme a digitação.
 * Só permite clientes já cadastrados (o cadastro fica em Configurações → Clientes).
 */
export function ClienteSelect({
  clientes,
  valor,
  onChange,
  invalido,
}: {
  clientes: Cliente[];
  valor: string | null;
  onChange: (id: string | null) => void;
  invalido?: boolean;
}) {
  const selecionado = valor ? clientes.find((c) => c.id === valor) : undefined;
  const [texto, setTexto] = useState(selecionado?.nome ?? "");
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const listaId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const digitado = selecionado && texto === selecionado.nome ? "" : texto;
  const sugestoes = useMemo(() => {
    const t = normalizar(digitado.trim());
    const palavras = t.split(/\s+/).filter(Boolean);
    return clientes
      .filter((c) => {
        const alvo = normalizar([c.nome, c.documento, c.telefone].join(" "));
        return palavras.every((p) => alvo.includes(p));
      })
      .sort((a, b) => {
        // Quem começa com o texto digitado aparece primeiro.
        const ia = normalizar(a.nome).startsWith(t) ? 0 : 1;
        const ib = normalizar(b.nome).startsWith(t) ? 0 : 1;
        return ia - ib || a.nome.localeCompare(b.nome, "pt-BR");
      })
      .slice(0, 50);
  }, [clientes, digitado]);

  function escolher(c: Cliente) {
    onChange(c.id);
    setTexto(c.nome);
    setAberto(false);
  }

  function teclado(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAberto(true);
      setAtivo((i) => Math.min(i + 1, sugestoes.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && aberto) {
      e.preventDefault();
      if (sugestoes[ativo]) escolher(sugestoes[ativo]);
    } else if (e.key === "Escape") {
      setAberto(false);
    }
  }

  return (
    <div className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          className={`${campo} pr-11 ${invalido ? "border-red-300" : ""}`}
          role="combobox"
          aria-expanded={aberto}
          aria-controls={listaId}
          aria-autocomplete="list"
          placeholder="Toque para escolher ou digite o nome"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setAtivo(0);
            setAberto(true);
            if (selecionado && e.target.value !== selecionado.nome) onChange(null);
          }}
          onFocus={() => setAberto(true)}
          onBlur={() =>
            setTimeout(() => {
              setAberto(false);
              // Texto que não corresponde a um cliente escolhido é descartado.
              setTexto((valor && clientes.find((c) => c.id === valor)?.nome) || "");
            }, 150)
          }
          onKeyDown={teclado}
          autoComplete="off"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Abrir lista de clientes"
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-mata-700"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setAberto((a) => !a);
            inputRef.current?.focus();
          }}
        >
          ▾
        </button>
      </div>

      {aberto && (
        <ul
          id={listaId}
          role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-mata-200 bg-white py-1 shadow-xl"
        >
          {sugestoes.length === 0 ? (
            <li className="px-3 py-3 text-sm text-stone-500">
              Nenhum cliente encontrado. Cadastre em <strong>Configurações → Clientes</strong>.
            </li>
          ) : (
            sugestoes.map((c, i) => (
              <li
                key={c.id}
                role="option"
                aria-selected={c.id === valor}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => escolher(c)}
                onMouseEnter={() => setAtivo(i)}
                className={`cursor-pointer px-3 py-2.5 text-sm ${i === ativo ? "bg-mata-50" : ""} ${c.id === valor ? "font-bold text-mata-800" : "text-mata-950"}`}
              >
                <div className="truncate font-semibold">{c.nome}</div>
                {(c.telefone || c.documento) && <div className="truncate text-xs text-stone-500">{[c.telefone, c.documento].filter(Boolean).join(" · ")}</div>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
