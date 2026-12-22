"use client";

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { alerta, dinheiro, formatarData, hoje, isNum, saldo, situacaoFinanceira, soma } from "@/lib/utils";
import { Cabecalho, Kpi, Painel, btn } from "./ui";
import type { Navegar } from "./App";

export function Dashboard({ ir }: { ir: Navegar }) {
  const { caixas, pagamentos } = useStore();

  const c = useMemo(() => {
    const por = (s: string) => caixas.filter((x) => x.situacao === s).length;
    const alertas = caixas.map(alerta);
    return {
      total: caixas.length,
      locadas: por("LOCADO"),
      recolher: por("RECOLHER"),
      disponiveis: por("DISPONÍVEL"),
      recolhidas: por("RECOLHIDA"),
      pendencias: por("PENDÊNCIA"),
      vencidas: alertas.filter((a) => a === "VENCIDO").length,
      venceHoje: alertas.filter((a) => a === "VENCE HOJE").length,
      semPrazo: alertas.filter((a) => a === "SEM PRAZO").length,
      aReceber: soma(pagamentos, (p) => p.devido),
      recebido: soma(pagamentos, (p) => p.pago),
      saldo: soma(pagamentos, saldo),
      semValor: pagamentos.filter((p) => !isNum(p.devido)).length,
      parciais: pagamentos.filter((p) => situacaoFinanceira(p) === "PARCIAL").length,
      locacoesInformadas: soma(pagamentos, (p) => p.quantidade),
    };
  }, [caixas, pagamentos]);

  const segmentos = [
    { rotulo: "Locadas", n: c.locadas, cor: "#397eac" },
    { rotulo: "Para recolher", n: c.recolher, cor: "#c96652" },
    { rotulo: "Disponíveis", n: c.disponiveis, cor: "#32966c" },
    { rotulo: "Recolhidas", n: c.recolhidas, cor: "#83b69c" },
    { rotulo: "Pendências / outros", n: c.pendencias, cor: "#d7a23d" },
  ];

  return (
    <>
      <Cabecalho titulo="Visão geral" descricao={`Operação de hoje, ${formatarData(hoje())}.`} />

      <form
        className="mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          const t = String(new FormData(e.currentTarget).get("q") ?? "").trim();
          ir("buscar", t || "TODOS");
        }}
      >
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-lg text-stone-400">⌕</span>
          <input
            name="q"
            type="search"
            enterKeyHint="search"
            placeholder="Buscar caixa… ex.: 59"
            aria-label="Buscar caixa"
            className="w-full rounded-2xl border border-mata-200 bg-white py-3.5 pl-11 pr-24 text-base shadow-sm outline-none focus:border-mata-500 focus:ring-4 focus:ring-mata-100"
          />
          <button className="absolute inset-y-1.5 right-1.5 rounded-xl bg-mata-700 px-4 text-sm font-semibold text-white">Buscar</button>
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi rotulo="Total de caixas" valor={c.total} detalhe="Cadastradas" onClick={() => ir("caixas")} />
        <Kpi rotulo="Locadas" valor={c.locadas} detalhe="Em operação" onClick={() => ir("caixas", "LOCADO")} />
        <Kpi rotulo="Para recolher" valor={c.recolher} detalhe="Retirada solicitada" tom="vermelho" onClick={() => ir("recolher", "RECOLHER")} />
        <Kpi rotulo="Vencidas" valor={c.vencidas} detalhe="Prazo ultrapassado" tom="vermelho" onClick={() => ir("recolher", "VENCIDO")} />
        <Kpi rotulo="Disponíveis" valor={c.disponiveis} detalhe="Prontas para locar" tom="verde" onClick={() => ir("caixas", "DISPONÍVEL")} />
        <Kpi rotulo="Pendências" valor={c.pendencias} detalhe="Verificar registro" tom="amarelo" onClick={() => ir("caixas", "PENDÊNCIA")} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Painel titulo="Situação das caixas">
          <div className="mb-4 flex h-3.5 overflow-hidden rounded-full bg-stone-100">
            {segmentos.map((s) => (
              <span key={s.rotulo} style={{ width: `${c.total ? (100 * s.n) / c.total : 0}%`, background: s.cor }} />
            ))}
          </div>
          <ul className="divide-y divide-stone-100">
            {segmentos.map((s) => (
              <li key={s.rotulo} className="flex items-center justify-between py-2.5 text-sm">
                <span className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: s.cor }} />
                  {s.rotulo}
                </span>
                <span className="font-bold tabular-nums">
                  {s.n} <span className="ml-1 text-xs font-normal text-stone-400">{c.total ? Math.round((100 * s.n) / c.total) : 0}%</span>
                </span>
              </li>
            ))}
          </ul>
        </Painel>

        <Painel titulo="Controle financeiro">
          <ul className="divide-y divide-stone-100 text-sm">
            <Linha rotulo="Clientes cadastrados" valor={pagamentos.length} />
            <Linha rotulo="Locações informadas" valor={c.locacoesInformadas} />
            <Linha rotulo="Total a receber lançado" valor={dinheiro(c.aReceber)} />
            <Linha rotulo="Total recebido lançado" valor={dinheiro(c.recebido)} />
            <Linha rotulo="Saldo pendente lançado" valor={dinheiro(c.saldo)} destaque />
            <Linha rotulo="Clientes sem valor informado" valor={c.semValor} />
            <Linha rotulo="Pagamentos parciais" valor={c.parciais} />
          </ul>
          {c.semValor > 0 && <p className="mt-2 text-xs text-stone-500">Valores em branco não entram nos totais — zero não significa quitação.</p>}
          <button className={`${btn.secundario} mt-3 w-full sm:w-auto`} onClick={() => ir("financeiro")}>
            Abrir financeiro
          </button>
        </Painel>
      </div>

      <Painel titulo="Alertas de prazo" className="mt-4">
        <ul className="divide-y divide-stone-100 text-sm">
          <Linha rotulo="Locadas com prazo vencido" valor={c.vencidas} />
          <Linha rotulo="Locadas vencendo hoje" valor={c.venceHoje} />
          <Linha rotulo="Locadas sem prazo" valor={c.semPrazo} />
        </ul>
        <p className="mt-2 text-xs text-stone-500">O vencimento é automático, mas a situação física só muda quando você confirma a retirada.</p>
        <button className={`${btn.primario} mt-3 w-full sm:w-auto`} onClick={() => ir("recolher")}>
          Ver fila de recolhimentos
        </button>
      </Painel>
    </>
  );
}

function Linha({ rotulo, valor, destaque }: { rotulo: string; valor: React.ReactNode; destaque?: boolean }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-stone-600">{rotulo}</span>
      <span className={`font-bold tabular-nums ${destaque ? "text-red-700" : ""}`}>{valor}</span>
    </li>
  );
}
