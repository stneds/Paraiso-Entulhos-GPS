"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { normalizar } from "@/lib/utils";
import { campo } from "./ui";

/** Uma opção da lista: `busca` são textos extras usados no filtro (telefone, documento…). */
export interface Opcao {
  valor: string;
  rotulo: string;
  detalhe?: string | null;
  busca?: (string | null | undefined)[];
}

/**
 * Filtra as opções pelo texto digitado: todas as palavras precisam aparecer
 * (sem diferenciar acentos/maiúsculas); quem começa com o texto vem primeiro.
 */
export function filtrarOpcoes(
  opcoes: Opcao[],
  texto: string,
  max = 50,
): Opcao[] {
  const t = normalizar(texto.trim());
  const palavras = t.split(/\s+/).filter(Boolean);
  return opcoes
    .filter((o) => {
      const alvo = normalizar(
        [o.rotulo, o.detalhe, ...(o.busca ?? [])].join(" "),
      );
      return palavras.every((p) => alvo.includes(p));
    })
    .sort((a, b) => {
      const ia = normalizar(a.rotulo).startsWith(t) ? 0 : 1;
      const ib = normalizar(b.rotulo).startsWith(t) ? 0 : 1;
      return (
        ia - ib || a.rotulo.localeCompare(b.rotulo, "pt-BR", { numeric: true })
      );
    })
    .slice(0, max);
}

/** Navegação por teclado comum aos dois campos (↑ ↓ Enter Esc). */
function useNavegacao(
  total: number,
  aberto: boolean,
  setAberto: (v: boolean) => void,
  escolher: (i: number) => void,
) {
  const [ativo, setAtivo] = useState(-1);
  function teclado(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAberto(true);
      setAtivo((i) => Math.min(i + 1, total - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && aberto && ativo >= 0 && ativo < total) {
      e.preventDefault();
      escolher(ativo);
    } else if (e.key === "Escape") {
      setAberto(false);
    }
  }
  return { ativo, setAtivo, teclado };
}

function Lista({
  id,
  opcoes,
  ativo,
  selecionado,
  setAtivo,
  escolher,
  vazio,
  topo,
}: {
  id: string;
  opcoes: Opcao[];
  ativo: number;
  selecionado?: string | null;
  setAtivo: (i: number) => void;
  escolher: (o: Opcao) => void;
  vazio?: ReactNode;
  topo?: ReactNode;
}) {
  if (!opcoes.length && !vazio && !topo) return null;
  return (
    <ul
      id={id}
      role="listbox"
      className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-mata-200 bg-white py-1 shadow-xl"
    >
      {topo}
      {opcoes.length === 0
        ? vazio && <li className="px-3 py-3 text-sm text-stone-500">{vazio}</li>
        : opcoes.map((o, i) => (
            <li
              key={o.valor}
              role="option"
              aria-selected={o.valor === selecionado}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(o)}
              onMouseEnter={() => setAtivo(i)}
              className={`cursor-pointer px-3 py-2.5 text-sm ${i === ativo ? "bg-mata-50" : ""} ${o.valor === selecionado ? "font-bold text-mata-800" : "text-mata-950"}`}
            >
              <div className="truncate font-semibold">{o.rotulo}</div>
              {o.detalhe && (
                <div className="truncate text-xs text-stone-500">
                  {o.detalhe}
                </div>
              )}
            </li>
          ))}
    </ul>
  );
}

/**
 * Seleção com digitação (autocomplete): abre a lista ao tocar, filtra conforme
 * a escrita e só aceita uma opção da lista. Com `rotuloTodos`, o valor vazio
 * vira a primeira opção ("Todos").
 */
export function Combobox({
  opcoes,
  valor,
  onChange,
  placeholder = "Toque para escolher ou digite",
  vazio = "Nada encontrado.",
  rotuloTodos,
  invalido,
  rotuloAcessivel,
}: {
  opcoes: Opcao[];
  valor: string | null;
  onChange: (valor: string | null) => void;
  placeholder?: string;
  vazio?: ReactNode;
  rotuloTodos?: string;
  invalido?: boolean;
  rotuloAcessivel?: string;
}) {
  const selecionado = valor ? opcoes.find((o) => o.valor === valor) : undefined;
  const rotuloAtual =
    selecionado?.rotulo ?? (rotuloTodos && !valor ? rotuloTodos : "");
  const [texto, setTexto] = useState(rotuloAtual);
  const [editando, setEditando] = useState(false);
  const [aberto, setAberto] = useState(false);
  const listaId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // Enquanto o texto é o da opção escolhida, mostra a lista inteira.
  const digitado = editando && texto !== rotuloAtual ? texto : "";
  const sugestoes = useMemo(
    () => filtrarOpcoes(opcoes, digitado),
    [opcoes, digitado],
  );
  const mostrarTodos = !!rotuloTodos && !digitado;

  function escolher(o: Opcao | null) {
    onChange(o ? o.valor : null);
    setTexto(o ? o.rotulo : (rotuloTodos ?? ""));
    setEditando(false);
    setAberto(false);
    inputRef.current?.blur();
  }

  const { ativo, setAtivo, teclado } = useNavegacao(
    sugestoes.length,
    aberto,
    setAberto,
    (i) => escolher(sugestoes[i]),
  );

  return (
    <div className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          className={`${campo} pr-11 ${invalido ? "border-red-300" : ""}`}
          role="combobox"
          aria-label={rotuloAcessivel}
          aria-expanded={aberto}
          aria-controls={listaId}
          aria-autocomplete="list"
          placeholder={placeholder}
          value={editando ? texto : rotuloAtual}
          onChange={(e) => {
            setTexto(e.target.value);
            setEditando(true);
            setAtivo(0);
            setAberto(true);
          }}
          onFocus={(e) => {
            setTexto(rotuloAtual);
            setEditando(true);
            setAberto(true);
            e.target.select();
          }}
          onBlur={() =>
            setTimeout(() => {
              // Texto que não virou uma escolha é descartado.
              setAberto(false);
              setEditando(false);
            }, 150)
          }
          onKeyDown={teclado}
          autoComplete="off"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Abrir lista"
          className="absolute inset-y-0 right-0 grid w-11 place-items-center text-mata-700"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (aberto) setAberto(false);
            else inputRef.current?.focus();
          }}
        >
          ▾
        </button>
      </div>

      {aberto && (
        <Lista
          id={listaId}
          opcoes={sugestoes}
          ativo={ativo}
          selecionado={valor}
          setAtivo={setAtivo}
          escolher={escolher}
          vazio={vazio}
          topo={
            mostrarTodos && (
              <li
                role="option"
                aria-selected={!valor}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => escolher(null)}
                className={`cursor-pointer border-b border-stone-100 px-3 py-2.5 text-sm font-semibold ${!valor ? "text-mata-800" : "text-stone-600"} hover:bg-mata-50`}
              >
                {rotuloTodos}
              </li>
            )
          }
        />
      )}
    </div>
  );
}

/**
 * Busca livre com sugestões: o texto digitado já filtra a tela, e a lista
 * sugere caixas/clientes parecidos para completar com um toque.
 */
export function CampoBusca({
  valor,
  onChange,
  sugestoes,
  placeholder,
  className = "",
  rotuloAcessivel = "Buscar",
}: {
  valor: string;
  onChange: (texto: string) => void;
  sugestoes: Opcao[];
  placeholder?: string;
  className?: string;
  rotuloAcessivel?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const listaId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const lista = useMemo(
    () =>
      valor.trim()
        ? filtrarOpcoes(sugestoes, valor, 50).filter(
            (o) => normalizar(o.rotulo) !== normalizar(valor.trim()),
          )
        : [],
    [sugestoes, valor],
  );

  function escolher(o: Opcao) {
    onChange(o.rotulo);
    setAberto(false);
    inputRef.current?.blur();
  }

  const { ativo, setAtivo, teclado } = useNavegacao(
    lista.length,
    aberto,
    setAberto,
    (i) => escolher(lista[i]),
  );

  return (
    <div className={`relative ${className}`}>
      <input
        ref={inputRef}
        className={campo}
        type="search"
        role="combobox"
        aria-label={rotuloAcessivel}
        aria-expanded={aberto && lista.length > 0}
        aria-controls={listaId}
        aria-autocomplete="list"
        placeholder={placeholder}
        value={valor}
        onChange={(e) => {
          onChange(e.target.value);
          setAtivo(-1);
          setAberto(true);
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={teclado}
        autoComplete="off"
      />
      {aberto && (
        <Lista
          id={listaId}
          opcoes={lista}
          ativo={ativo}
          setAtivo={setAtivo}
          escolher={escolher}
        />
      )}
    </div>
  );
}

/** Sugestões padrão para buscas: códigos das caixas e nomes dos clientes. */
export function useSugestoesBusca({
  caixas = true,
  clientes = true,
}: { caixas?: boolean; clientes?: boolean } = {}): Opcao[] {
  const { caixas: listaCaixas, clientes: listaClientes } = useStore();
  return useMemo(() => {
    const r: Opcao[] = [];
    if (caixas)
      for (const c of listaCaixas)
        r.push({
          valor: "cx:" + c.id,
          rotulo: c.codigo,
          detalhe: c.cliente ? `Caixa · ${c.cliente}` : "Caixa",
        });
    if (clientes)
      for (const c of listaClientes)
        r.push({
          valor: "cl:" + c.id,
          rotulo: c.nome,
          detalhe: "Cliente",
          busca: [c.telefone, c.documento],
        });
    return r;
  }, [caixas, clientes, listaCaixas, listaClientes]);
}
