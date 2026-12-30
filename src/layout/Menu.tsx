"use client";

import { Fragment, useRef, useState } from "react";
import { useTravarRolagem } from "@/components/ui";
import { BARRA_INFERIOR, GRUPO_CAIXAS, GRUPO_CONFIG, ITENS, type ItemGrupo, type Navegar, type Pagina } from "./navegacao";

export function BotaoBarra({ ativo, icone, rotulo, onClick }: { ativo: boolean; icone: string; rotulo: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${ativo ? "text-mata-700" : "text-stone-400"}`}>
      <span className={`grid h-7 w-12 place-items-center rounded-full text-lg leading-none ${ativo ? "bg-mata-100" : ""}`}>{icone}</span>
      {rotulo}
    </button>
  );
}

/** Abas Controle / Mapa no topo do módulo Caixas (no celular não há barra lateral). */
export function AbasCaixas({ pagina, ir }: { pagina: Pagina; ir: Navegar }) {
  return (
    <div className="nao-imprimir mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-mata-100 lg:hidden">
      {GRUPO_CAIXAS.map((g) => (
        <button key={g.id} onClick={() => ir(g.id)} className={`rounded-xl py-2 text-sm font-semibold transition ${pagina === g.id ? "bg-mata-700 text-white" : "text-stone-600"}`}>
          {g.icone} {g.rotulo}
        </button>
      ))}
    </div>
  );
}

export function Grupo({
  rotulo,
  icone,
  itens,
  pagina,
  ir,
  admin,
  escuro,
}: {
  rotulo: string;
  icone: string;
  itens: ItemGrupo[];
  pagina: Pagina;
  ir: Navegar;
  admin: boolean;
  escuro?: boolean;
}) {
  const dentro = itens.some((c) => c.id === pagina);
  const [aberto, setAberto] = useState(dentro);
  const caixaRef = useRef<HTMLDivElement>(null);
  const visiveis = itens.filter((c) => !c.soAdmin || admin);
  const base = escuro
    ? "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition"
    : "flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left font-semibold";
  const ativo = (sel: boolean) => (escuro ? (sel ? "bg-white/15 text-white" : "text-mata-200 hover:bg-white/5") : sel ? "bg-mata-50 text-mata-800" : "text-mata-950");

  function alternar() {
    setAberto(!aberto);
    // Em tela baixa, rola o menu até a lista aberta aparecer inteira.
    if (!aberto) requestAnimationFrame(() => caixaRef.current?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <div ref={caixaRef}>
      <button className={`${base} ${ativo(dentro && !aberto)}`} onClick={alternar} aria-expanded={aberto}>
        <span className={`${escuro ? "w-5 text-base" : "w-6 text-lg"} text-center`}>{icone}</span>
        <span className="flex-1">{rotulo}</span>
        <span className={`text-xs transition ${aberto ? "rotate-180" : ""}`}>▾</span>
      </button>
      {aberto && (
        <div className={`mt-1 space-y-1 border-l ${escuro ? "ml-5 border-white/15 pl-2" : "ml-7 border-mata-100 pl-2"}`}>
          {visiveis.map((c, i) => (
            <Fragment key={c.id}>
              {c.secao && c.secao !== visiveis[i - 1]?.secao && (
                <p className={`pt-2 text-[11px] font-bold uppercase tracking-wide ${escuro ? "px-3 text-mata-200" : "px-4 text-stone-500"}`}>{c.secao}</p>
              )}
              <button onClick={() => ir(c.id)} className={`${base} ${escuro ? "py-2" : "py-3"} ${ativo(pagina === c.id)}`}>
                <span className={`${escuro ? "w-5" : "w-6"} text-center`}>{c.icone}</span>
                {c.rotulo}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

export function MenuMais({ pagina, ir, admin, fechar, onSair }: { pagina: Pagina; ir: Navegar; admin: boolean; fechar: () => void; onSair: () => void }) {
  useTravarRolagem(true);
  return (
    <div className="fixed inset-0 z-50 flex items-end overscroll-none bg-mata-950/50 lg:hidden" onClick={(e) => e.target === e.currentTarget && fechar()}>
      <div className="animar-folha max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-stone-200" />
        {ITENS.filter((i) => !BARRA_INFERIOR.includes(i.id)).map((i) => (
          <button
            key={i.id}
            onClick={() => ir(i.id)}
            className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left font-semibold ${pagina === i.id ? "bg-mata-50 text-mata-800" : "text-mata-950"}`}
          >
            <span className="w-6 text-center text-lg">{i.icone}</span>
            {i.rotulo}
          </button>
        ))}
        <Grupo rotulo="Configurações" icone="⚙" itens={GRUPO_CONFIG} pagina={pagina} ir={ir} admin={admin} />
        <div className="my-2 border-t border-stone-100" />
        <button className="flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left font-semibold text-red-700" onClick={onSair}>
          <span className="w-6 text-center text-lg">⎋</span>
          Sair
        </button>
      </div>
    </div>
  );
}
