"use client";

import { useEffect, useMemo, useState } from "react";
import { buscarLocacoes, useStore, type LocacaoComRecebimentos } from "@/lib/store";
import {
  agrupar,
  baixarCSV,
  dinheiro,
  diasComCliente,
  formatarData,
  hoje,
  limitesDoMes,
  mesAnterior,
  mesAtual,
  mesSeguinte,
  noPeriodo,
  paraMovimento,
  nomeDoMes,
  normalizar,
  type Dimensao,
  type GrupoMovimento,
  type Movimento,
} from "@/lib/utils";
import { Cabecalho, Kpi, Painel, Tag, btn, campo, useUI } from "./ui";
import { Logo } from "./Logo";

const DIMENSOES: { id: Dimensao; rotulo: string; singular: string }[] = [
  { id: "cliente", rotulo: "Por cliente", singular: "Cliente" },
  { id: "caixa", rotulo: "Por caixa", singular: "Caixa" },
  { id: "endereco", rotulo: "Por endereço", singular: "Endereço" },
];

type TipoPeriodo = "mes" | "intervalo" | "tudo";

export function RelatoriosPage() {
  const { caixas, locacoes, recebimentos, clientesPorId, pendentes, ultimaAtualizacao } = useStore();
  const { aviso } = useUI();
  const [dim, setDim] = useState<Dimensao>("cliente");
  const [tipo, setTipo] = useState<TipoPeriodo>("mes");
  const [mes, setMes] = useState(mesAtual());
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [selecionado, setSelecionado] = useState("");
  const [busca, setBusca] = useState("");

  const periodo = tipo === "mes" ? limitesDoMes(mes) : tipo === "intervalo" ? { de, ate } : { de: "", ate: "" };
  const datasInvalidas = !!(periodo.de && periodo.ate && periodo.de > periodo.ate);
  const textoPeriodo =
    tipo === "mes" ? nomeDoMes(mes) : tipo === "intervalo" ? `${formatarData(de) === "—" ? "início" : formatarData(de)} a ${formatarData(ate) === "—" ? "hoje" : formatarData(ate)}` : "Todo o histórico";

  // Locações do período vêm do servidor; as em aberto deste aparelho (inclusive não sincronizadas) têm prioridade.
  const [doServidor, setDoServidor] = useState<LocacaoComRecebimentos[] | null>(null);
  const [erroBusca, setErroBusca] = useState("");
  const [carregando, setCarregando] = useState(false);
  useEffect(() => {
    if (datasInvalidas) return;
    let vivo = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- indicador de carregamento da busca
    setCarregando(true);
    buscarLocacoes(periodo.de || undefined, periodo.ate || undefined)
      .then((r) => {
        if (!vivo) return;
        setDoServidor(r);
        setErroBusca("");
      })
      .catch((e) => vivo && setErroBusca((e as Error).message))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [periodo.de, periodo.ate, datasInvalidas, ultimaAtualizacao]);

  const todos = useMemo(() => {
    const sit = new Map(caixas.map((c) => [c.locacao_id, c.situacao]));
    const locais = new Set(locacoes.map((l) => l.id));
    const lista = locacoes.map((l) => paraMovimento(l, recebimentos, clientesPorId, sit.get(l.id)));
    for (const l of doServidor ?? []) if (!locais.has(l.id)) lista.push(paraMovimento(l, l.recebimentos, clientesPorId, sit.get(l.id)));
    return lista.sort((a, b) => (b.entrega || "").localeCompare(a.entrega || ""));
  }, [caixas, locacoes, recebimentos, clientesPorId, doServidor]);
  const doPeriodo = useMemo(() => (datasInvalidas ? [] : todos.filter((m) => noPeriodo(m, periodo.de, periodo.ate))), [todos, periodo.de, periodo.ate, datasInvalidas]);
  const grupos = useMemo(() => agrupar(doPeriodo, dim), [doPeriodo, dim]);
  const opcoes = useMemo(() => agrupar(todos, dim), [todos, dim]);
  const grupo = selecionado ? grupos.find((g) => g.chave === selecionado) : undefined;
  const nomeSelecionado = opcoes.find((g) => g.chave === selecionado)?.nome ?? "";
  const listaGrupos = busca ? grupos.filter((g) => normalizar(g.nome).includes(normalizar(busca))) : grupos;
  const d = DIMENSOES.find((x) => x.id === dim)!;

  const totais = {
    movimentos: doPeriodo.length,
    naRua: doPeriodo.filter((m) => m.situacao !== "RECOLHIDA").length,
    recolhidas: doPeriodo.filter((m) => m.situacao === "RECOLHIDA").length,
    grupos: grupos.length,
    valor: doPeriodo.reduce((a, m) => a + (m.valor ?? 0), 0),
    pago: doPeriodo.reduce((a, m) => a + m.pago, 0),
    saldo: doPeriodo.reduce((a, m) => a + (m.saldo ?? 0), 0),
  };

  function trocarDim(nova: Dimensao) {
    setDim(nova);
    setSelecionado("");
    setBusca("");
  }

  function exportar() {
    if (datasInvalidas) return aviso("Confira as datas.");
    const cab = ["Caixa", "Cliente", "Endereço", "Entrega", "Prazo", "Recolhida em", "Dias com o cliente", "Situação", "Valor (R$)", "Pago (R$)", "Em aberto (R$)", "Pagamento"];
    const linha = (m: Movimento) => [m.caixa, m.cliente, m.endereco, m.entrega, m.prazo, m.recolhida_em ? formatarData(m.recolhida_em) : null, diasComCliente(m), m.situacao, m.valor, m.pago, m.saldo, m.financeiro];
    const linhas: unknown[][] = [[`Relatório de movimento ${d.rotulo.toLowerCase()}`, textoPeriodo, grupo ? `${d.singular}: ${grupo.nome}` : ""], []];
    if (grupo) {
      linhas.push(cab, ...grupo.movimentos.map(linha));
    } else {
      linhas.push([d.singular, "Locações", "Na rua", "Recolhidas", "Valor (R$)", "Pago (R$)", "Em aberto (R$)"]);
      linhas.push(...grupos.map((g) => [g.nome, g.movimentos.length, g.naRua, g.recolhidas, g.valor || null, g.pago || null, g.saldo || null]));
      linhas.push([], ["Movimentos"], [d.singular, ...cab]);
      for (const g of grupos) for (const m of g.movimentos) linhas.push([g.nome, ...linha(m)]);
    }
    const sufixo = grupo ? "-" + normalizar(grupo.nome).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) : "";
    baixarCSV(`paraiso-movimento-${dim}${sufixo}-${tipo === "mes" ? mes : hoje()}.csv`, linhas);
  }

  return (
    <>
      {/* Cabeçalho que só aparece na impressão / PDF */}
      <div className="mb-4 hidden border-b border-stone-300 pb-3 print:block">
        <div className="flex items-center gap-2.5">
          <Logo className="size-10" />
          <div className="text-lg font-extrabold">PARAÍSO ENTULHO</div>
        </div>
        <div className="text-sm">
          Relatório de movimento {d.rotulo.toLowerCase()} · {textoPeriodo}
          {grupo ? ` · ${d.singular}: ${grupo.nome}` : ""}
        </div>
        <div className="text-xs text-stone-500">Emitido em {formatarData(hoje())}</div>
      </div>

      <div className="nao-imprimir">
        <Cabecalho titulo="Relatórios" descricao="Movimento das caixas por cliente, por caixa e por endereço." />
      </div>

      {/* Dimensão */}
      <div className="nao-imprimir mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 ring-1 ring-mata-100">
        {DIMENSOES.map((x) => (
          <button
            key={x.id}
            onClick={() => trocarDim(x.id)}
            className={`rounded-xl px-2 py-2.5 text-sm font-semibold transition ${dim === x.id ? "bg-mata-700 text-white shadow-sm" : "text-stone-600"}`}
          >
            {x.rotulo}
          </button>
        ))}
      </div>

      {/* Período e filtro */}
      <Painel className="nao-imprimir">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {(
            [
              ["mes", "Mês"],
              ["intervalo", "Escolher datas"],
              ["tudo", "Tudo"],
            ] as [TipoPeriodo, string][]
          ).map(([id, r]) => (
            <button
              key={id}
              onClick={() => setTipo(id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${tipo === id ? "bg-mata-700 text-white" : "bg-mata-50 text-mata-900 ring-1 ring-mata-100"}`}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {tipo === "mes" && (
            <label className="col-span-2 flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
              Mês
              <div className="flex gap-2">
                <button type="button" className={`${btn.secundario} px-3`} onClick={() => setMes(mesAnterior(mes))} aria-label="Mês anterior">
                  ‹
                </button>
                <input className={campo} type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
                <button
                  type="button"
                  className={`${btn.secundario} px-3`}
                  onClick={() => {
                    setMes(mesSeguinte(mes));
                  }}
                  aria-label="Próximo mês"
                >
                  ›
                </button>
              </div>
            </label>
          )}
          {tipo === "intervalo" && (
            <>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
                Entrega de
                <input className={campo} type="date" value={de} onChange={(e) => setDe(e.target.value)} />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
                Entrega até
                <input className={campo} type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
              </label>
            </>
          )}
          <label className="col-span-2 flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
            {d.singular}
            <select className={campo} value={selecionado} onChange={(e) => setSelecionado(e.target.value)}>
              <option value="">Todos — resumo {d.rotulo.toLowerCase()}</option>
              {opcoes
                .slice()
                .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }))
                .map((g) => (
                  <option key={g.chave} value={g.chave}>
                    {g.nome}
                  </option>
                ))}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button className={btn.primario} onClick={exportar}>
            Exportar CSV (Excel)
          </button>
          <button className={btn.secundario} onClick={() => window.print()}>
            Imprimir / salvar PDF
          </button>
        </div>
        <p className="mt-3 text-xs text-stone-500">O período considera a data de entrega da caixa. Cada entrega conta como uma locação.</p>
        {carregando && <p className="mt-1 text-xs text-mata-700">Buscando locações do período…</p>}
        {erroBusca && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{erroBusca} Mostrando só as locações em aberto salvas neste aparelho.</p>}
      </Painel>

      {datasInvalidas ? (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">A data inicial não pode ser posterior à final.</p>
      ) : (
        <>
          <p className="mb-3 mt-5 font-bold text-mata-900">
            {textoPeriodo}
            {selecionado && ` · ${nomeSelecionado}`}
          </p>

          {selecionado ? (
            <Detalhe grupo={grupo} dim={dim} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi rotulo="Locações no período" valor={totais.movimentos} />
                <Kpi rotulo="Ainda na rua" valor={totais.naRua} tom="vermelho" />
                <Kpi rotulo="Recolhidas" valor={totais.recolhidas} tom="verde" />
                <Kpi rotulo={dim === "cliente" ? "Clientes" : dim === "caixa" ? "Caixas usadas" : "Endereços"} valor={totais.grupos} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                <Kpi rotulo="Valor das locações" valor={<span className="text-lg sm:text-2xl">{dinheiro(totais.valor)}</span>} />
                <Kpi rotulo="Recebido" valor={<span className="text-lg sm:text-2xl">{dinheiro(totais.pago)}</span>} tom="verde" />
                <Kpi rotulo="Em aberto" valor={<span className="text-lg sm:text-2xl">{dinheiro(totais.saldo)}</span>} tom="vermelho" />
              </div>

              <div className="nao-imprimir mt-4">
                <input className={campo} type="search" placeholder={`Filtrar ${d.singular.toLowerCase()}…`} value={busca} onChange={(e) => setBusca(e.target.value)} />
              </div>

              <div className="mt-3 overflow-hidden rounded-2xl border border-mata-100 bg-white shadow-sm">
                {listaGrupos.length === 0 ? (
                  <p className="p-6 text-center text-sm text-stone-500">Nenhum movimento no período.</p>
                ) : (
                  <ul className="divide-y divide-stone-100">
                    {listaGrupos.map((g) => (
                      <li key={g.chave}>
                        <button onClick={() => setSelecionado(g.chave)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-mata-50/50">
                          <div className="min-w-0 flex-1">
                            <div className={`truncate font-semibold text-mata-950 ${dim === "caixa" ? "capitalize" : ""}`}>{g.nome}</div>
                            <div className="mt-0.5 text-xs text-stone-500">
                              {g.naRua > 0 && <span className="text-red-700">{g.naRua} na rua · </span>}
                              {g.recolhidas} recolhida(s)
                              {g.valor > 0 && ` · ${dinheiro(g.valor)}`}
                              {g.saldo > 0 && <span className="text-red-700"> · {dinheiro(g.saldo)} em aberto</span>}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-xl font-extrabold tabular-nums text-mata-900">{g.movimentos.length}</div>
                            <div className="text-[10px] uppercase text-stone-400">locações</div>
                          </div>
                          <span className="nao-imprimir text-stone-300">›</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
          {pendentes.length > 0 && <p className="mt-3 text-xs text-stone-500">Inclui alterações deste aparelho ainda não sincronizadas.</p>}
        </>
      )}
    </>
  );
}

function Detalhe({ grupo, dim }: { grupo?: GrupoMovimento; dim: Dimensao }) {
  if (!grupo || grupo.movimentos.length === 0) return <Painel>Nenhum movimento no período.</Painel>;
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <Kpi rotulo="Locações" valor={grupo.movimentos.length} />
        <Kpi rotulo="Na rua" valor={grupo.naRua} tom="vermelho" />
        <Kpi rotulo="Recolhidas" valor={grupo.recolhidas} tom="verde" />
      </div>
      <p className="mt-2 text-sm">
        Valor <strong>{dinheiro(grupo.valor)}</strong> · recebido <strong className="text-emerald-700">{dinheiro(grupo.pago)}</strong> · em aberto{" "}
        <strong className="text-red-700">{dinheiro(grupo.saldo)}</strong>
      </p>

      <div className="mt-4 space-y-2">
        {grupo.movimentos.map((m) => {
          const dias = diasComCliente(m);
          return (
            <div key={m.id} className="break-inside-avoid rounded-2xl border border-mata-100 bg-white p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {/* Mostra o que NÃO é a dimensão escolhida */}
                  <div className="font-bold capitalize text-mata-950">{dim === "caixa" ? m.cliente : m.caixa}</div>
                  <div className="text-sm text-stone-600">
                    {dim === "endereco" ? m.cliente : m.endereco || "Sem endereço"}
                  </div>
                </div>
                <Tag valor={m.situacao} />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2 text-xs">
                <div>
                  <div className="text-stone-500">Entrega</div>
                  <div className="font-semibold">{formatarData(m.entrega)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Recolhida</div>
                  <div className="font-semibold">{m.recolhida_em ? formatarData(m.recolhida_em) : m.situacao === "RECOLHIDA" ? "sem data" : "na rua"}</div>
                </div>
                <div>
                  <div className="text-stone-500">Dias</div>
                  <div className="font-semibold">{dias ?? "—"}</div>
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-stone-600">
                <span>
                  {m.valor == null ? "Valor não informado" : `Valor ${dinheiro(m.valor)} · pago ${dinheiro(m.pago)}`}
                  {m.saldo ? <strong className="text-red-700"> · falta {dinheiro(m.saldo)}</strong> : null}
                </span>
                <Tag valor={m.financeiro} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
