"use client";

import { useEffect, useMemo, useState } from "react";
import { buscarLocacoes, useStore, type LocacaoComRecebimentos } from "@/lib/store";
import {
  agrupar,
  casaStatus,
  diasDeAtraso,
  statusPrazo,
  ROTULO_STATUS,
  STATUS_ATUAIS,
  STATUS_RELATORIO,
  type StatusRelatorio,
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
import { Cabecalho, Kpi, Modal, Painel, Tag, btn, campo, useUI } from "./ui";
import { CampoBusca, Combobox, type Opcao } from "./Combobox";
import { abrirPdf, baixarPdf, compartilharPdf, gerarPdf, nomeArquivo, podeCompartilharArquivo, type RelatorioPdf } from "@/lib/pdf";

const DIMENSOES: { id: Dimensao; rotulo: string; singular: string }[] = [
  { id: "cliente", rotulo: "Por cliente", singular: "Cliente" },
  { id: "caixa", rotulo: "Por caixa", singular: "Caixa" },
  { id: "endereco", rotulo: "Por endereço", singular: "Endereço" },
];

type TipoPeriodo = "mes" | "intervalo" | "tudo";
type Visao = "grupos" | "lista";
type Ordem = "atraso" | "prazo" | "entrega" | "cliente" | "caixa";
const ORDENS: [Ordem, string][] = [
  ["atraso", "Maior atraso"],
  ["prazo", "Prazo mais antigo"],
  ["entrega", "Entrega mais recente"],
  ["cliente", "Cliente (A–Z)"],
  ["caixa", "Caixa"],
];

function ordenar(lista: Movimento[], ordem: Ordem): Movimento[] {
  const l = lista.slice();
  const txt = (a: string | null, b: string | null) => (a || "￿").localeCompare(b || "￿", "pt-BR", { numeric: true });
  l.sort((a, b) => {
    switch (ordem) {
      case "atraso":
        return (diasDeAtraso(b) ?? -1) - (diasDeAtraso(a) ?? -1) || txt(a.prazo, b.prazo);
      case "prazo":
        return txt(a.prazo, b.prazo);
      case "entrega":
        return (b.entrega || "").localeCompare(a.entrega || "");
      case "cliente":
        return txt(a.cliente, b.cliente) || txt(a.caixa, b.caixa);
      case "caixa":
        return txt(a.caixa, b.caixa);
    }
  });
  return l;
}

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
  const [status, setStatus] = useState<StatusRelatorio>("TODOS");
  const [visao, setVisao] = useState<Visao>("grupos");
  const [ordem, setOrdem] = useState<Ordem>("atraso");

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
  const contagem = useMemo(() => {
    const c = {} as Record<StatusRelatorio, number>;
    for (const st of STATUS_RELATORIO) c[st] = doPeriodo.filter((m) => casaStatus(m, st)).length;
    return c;
  }, [doPeriodo]);
  const filtrados = useMemo(() => doPeriodo.filter((m) => casaStatus(m, status)), [doPeriodo, status]);
  const grupos = useMemo(() => agrupar(filtrados, dim), [filtrados, dim]);
  const opcoes = useMemo(() => agrupar(todos, dim), [todos, dim]);
  const grupo = selecionado ? grupos.find((g) => g.chave === selecionado) : undefined;
  const opcoesCombo = useMemo<Opcao[]>(
    () => opcoes.map((g) => ({ valor: g.chave, rotulo: g.nome, detalhe: `${g.movimentos.length} locação(ões) no período${g.naRua ? ` · ${g.naRua} a coletar` : ""}` })),
    [opcoes],
  );
  const sugestoesLista = useMemo<Opcao[]>(() => {
    const vistos = new Map<string, Opcao>();
    for (const m of filtrados) {
      if (!vistos.has("cx" + m.caixa)) vistos.set("cx" + m.caixa, { valor: "cx" + m.caixa, rotulo: m.caixa, detalhe: "Caixa" });
      if (!vistos.has("cl" + m.cliente)) vistos.set("cl" + m.cliente, { valor: "cl" + m.cliente, rotulo: m.cliente, detalhe: "Cliente" });
    }
    return [...vistos.values()];
  }, [filtrados]);
  const nomeSelecionado = opcoes.find((g) => g.chave === selecionado)?.nome ?? "";
  const listaGrupos = busca ? grupos.filter((g) => normalizar(g.nome).includes(normalizar(busca))) : grupos;
  const d = DIMENSOES.find((x) => x.id === dim)!;

  const atrasos = filtrados.map(diasDeAtraso).filter((d): d is number => d != null && d > 0);
  const totais = {
    movimentos: filtrados.length,
    naRua: filtrados.filter((m) => m.situacao !== "RECOLHIDA").length,
    recolhidas: filtrados.filter((m) => m.situacao === "RECOLHIDA").length,
    grupos: grupos.length,
    valor: filtrados.reduce((a, m) => a + (m.valor ?? 0), 0),
    pago: filtrados.reduce((a, m) => a + m.pago, 0),
    saldo: filtrados.reduce((a, m) => a + (m.saldo ?? 0), 0),
    comAtraso: atrasos.length,
    mediaAtraso: atrasos.length ? Math.round(atrasos.reduce((a, d) => a + d, 0) / atrasos.length) : 0,
    maiorAtraso: atrasos.length ? Math.max(...atrasos) : 0,
  };
  const listaOrdenada = useMemo(() => {
    const termo = normalizar(busca);
    const l = termo ? filtrados.filter((m) => normalizar([m.caixa, m.cliente, m.endereco].join(" ")).includes(termo)) : filtrados;
    return ordenar(l, ordem);
  }, [filtrados, busca, ordem]);
  const telefone = (m: Movimento) => (m.cliente_id ? clientesPorId.get(m.cliente_id)?.telefone : null) ?? null;
  const textoStatus = status === "TODOS" ? "" : ROTULO_STATUS[status];

  function escolherStatus(s: StatusRelatorio) {
    setStatus(s);
    setSelecionado("");
    if (s !== "TODOS") {
      setVisao("lista");
      if (s === "VENCIDO" || s === "RECOLHIDA COM ATRASO") setOrdem("atraso");
      // Situação atual da rua: considerar todas as entregas, não só as do mês.
      if (STATUS_ATUAIS.includes(s) && tipo === "mes") setTipo("tudo");
    }
  }

  function trocarDim(nova: Dimensao) {
    setDim(nova);
    setSelecionado("");
    setBusca("");
  }

  const [gerando, setGerando] = useState(false);
  const [pdf, setPdf] = useState<{ arquivo: Blob; nome: string; titulo: string; linhas: number } | null>(null);

  /** Monta o PDF do que está na tela (status, período, agrupamento ou lista). */
  async function gerarRelatorio() {
    if (datasInvalidas) return aviso("Confira as datas.");
    const listaPlana = grupo ? ordenar(grupo.movimentos, ordem) : visao === "lista" ? listaOrdenada : null;
    const titulo = grupo
      ? `${d.singular}: ${grupo.nome}`
      : status !== "TODOS"
        ? `Relatório de caixas: ${ROTULO_STATUS[status]}`
        : visao === "lista"
          ? "Relatório de locações"
          : `Relatório de locações ${d.rotulo.toLowerCase()}`;
    const detalhes = [`Período (data de entrega): ${textoPeriodo}`];
    if (grupo && textoStatus) detalhes.push(`Status: ${textoStatus}`);
    if (busca && !grupo) detalhes.push(`Filtro: "${busca}"`);
    if (listaPlana) detalhes.push(`Ordenado por: ${ORDENS.find(([id]) => id === ordem)![1].toLowerCase()}`);

    const base = grupo
      ? { movimentos: grupo.movimentos.length, naRua: grupo.naRua, recolhidas: grupo.recolhidas, valor: grupo.valor, pago: grupo.pago, saldo: grupo.saldo }
      : totais;
    const atrasosPdf = (listaPlana ?? filtrados).map(diasDeAtraso).filter((x): x is number => x != null && x > 0);
    const resumo = [
      { rotulo: "Locações", valor: String(listaPlana ? listaPlana.length : base.movimentos) },
      { rotulo: "Coletar", valor: String(base.naRua) },
      { rotulo: "Recolhidas", valor: String(base.recolhidas) },
      ...(atrasosPdf.length
        ? [
          { rotulo: "Passaram do prazo", valor: String(atrasosPdf.length), alerta: true },
          { rotulo: "Atraso médio / maior", valor: `${Math.round(atrasosPdf.reduce((a, x) => a + x, 0) / atrasosPdf.length)} d / ${Math.max(...atrasosPdf)} d`, alerta: true },
        ]
        : []),
      { rotulo: "Recebido", valor: dinheiro(base.pago) },
      { rotulo: "Em aberto", valor: dinheiro(base.saldo), alerta: base.saldo > 0 },
    ];

    let conteudo: Pick<RelatorioPdf, "colunas" | "linhas" | "destacar" | "paisagem" | "rodapeTabela">;
    if (listaPlana) {
      conteudo = {
        paisagem: true,
        colunas: [
          { titulo: "Caixa", largura: 20 },
          { titulo: "Cliente", largura: 42 },
          { titulo: "Telefone", largura: 27 },
          { titulo: "Endereço" },
          { titulo: "Entrega", largura: 19, alinhar: "center" },
          { titulo: "Prazo", largura: 19, alinhar: "center" },
          { titulo: "Recolhida", largura: 19, alinhar: "center" },
          { titulo: "Atraso", largura: 16, alinhar: "right" },
          { titulo: "Situação", largura: 30 },
          { titulo: "Em aberto", largura: 22, alinhar: "right" },
        ],
        linhas: listaPlana.map((m) => {
          const atraso = diasDeAtraso(m);
          return [
            m.caixa.replace(/^caixa/i, "Caixa"),
            m.cliente,
            telefone(m) ?? "",
            m.endereco ?? "",
            formatarData(m.entrega),
            formatarData(m.prazo),
            m.recolhida_em ? formatarData(m.recolhida_em) : m.situacao === "RECOLHIDA" ? "sem data" : "a coletar",
            atraso ? `${atraso} d` : "-",
            statusPrazo(m) + (m.situacao === "RECOLHER" ? " / RECOLHER" : ""),
            m.valor == null ? "sem valor" : m.saldo ? dinheiro(m.saldo) : "-",
          ];
        }),
        destacar: (i, c) => {
          const m = listaPlana[i];
          if (c === 7) return (diasDeAtraso(m) ?? 0) > 0;
          if (c === 8) return statusPrazo(m) === "VENCIDO";
          if (c === 9) return (m.saldo ?? 0) > 0;
          return false;
        },
      };
    } else {
      conteudo = {
        paisagem: false,
        colunas: [
          { titulo: d.singular },
          { titulo: "Locações", alinhar: "right", largura: 20 },
          { titulo: "Coletar", alinhar: "right", largura: 17 },
          { titulo: "Recolhidas", alinhar: "right", largura: 21 },
          { titulo: "Recebido", alinhar: "right", largura: 26 },
          { titulo: "Em aberto", alinhar: "right", largura: 26 },
        ],
        linhas: listaGrupos.map((g) => [g.nome, String(g.movimentos.length), String(g.naRua), String(g.recolhidas), g.pago ? dinheiro(g.pago) : "-", g.saldo ? dinheiro(g.saldo) : "-"]),
        destacar: (i, c) => c === 5 && listaGrupos[i].saldo > 0,
        rodapeTabela: [
          `Total (${listaGrupos.length})`,
          String(listaGrupos.reduce((a, g) => a + g.movimentos.length, 0)),
          String(listaGrupos.reduce((a, g) => a + g.naRua, 0)),
          String(listaGrupos.reduce((a, g) => a + g.recolhidas, 0)),
          dinheiro(listaGrupos.reduce((a, g) => a + g.pago, 0)),
          dinheiro(listaGrupos.reduce((a, g) => a + g.saldo, 0)),
        ],
      };
    }
    if (!conteudo.linhas.length) return aviso("Nada para gerar com estes filtros.");

    setGerando(true);
    try {
      const arquivo = await gerarPdf({ titulo, detalhes, resumo, ...conteudo });
      const nome = nomeArquivo("paraiso", status !== "TODOS" ? ROTULO_STATUS[status] : "locacoes", grupo?.nome ?? "", tipo === "mes" ? mes : hoje());
      setPdf({ arquivo, nome, titulo, linhas: conteudo.linhas.length });
    } catch (e) {
      aviso("Não foi possível gerar o PDF: " + (e as Error).message);
    } finally {
      setGerando(false);
    }
  }

  return (
    <>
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
          <div className="col-span-2 flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
            {d.singular}
            <Combobox
              key={dim}
              opcoes={opcoesCombo}
              valor={selecionado || null}
              onChange={(v) => setSelecionado(v ?? "")}
              rotuloTodos={`Todos — resumo ${d.rotulo.toLowerCase()}`}
              placeholder={`Digite ou escolha ${dim === "endereco" ? "o endereço" : dim === "caixa" ? "a caixa" : "o cliente"}`}
              vazio={`Nenhum${dim === "caixa" ? "a caixa" : dim === "endereco" ? " endereço" : " cliente"} com locação neste período.`}
              rotuloAcessivel={d.singular}
            />
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 text-[13px] font-semibold text-mata-900">Status</div>
          <div className="-mx-1 flex flex-wrap gap-1.5 px-1">
            {STATUS_RELATORIO.map((st) => (
              <button
                key={st}
                onClick={() => escolherStatus(st)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${status === st ? "bg-mata-700 text-white" : "bg-white text-stone-600 ring-1 ring-mata-100"}`}
              >
                {ROTULO_STATUS[st]}
                <span className={`ml-1.5 rounded-full px-1.5 tabular-nums ${status === st ? "bg-white/20" : "bg-mata-50"}`}>{contagem[st]}</span>
              </button>
            ))}
          </div>
          {STATUS_ATUAIS.includes(status) && tipo !== "tudo" && (
            <p className="mt-1.5 text-xs text-amber-800">Mostrando só caixas entregues no período escolhido. Use “Tudo” para ver todas as caixas a coletar.</p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button className={`${btn.primario} w-full py-3 sm:w-auto`} onClick={gerarRelatorio} disabled={gerando || carregando}>
            {gerando ? "Gerando PDF…" : "📄 Gerar PDF do relatório"}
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
          <div className="mb-3 mt-5 flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-mata-900">
              {textoPeriodo}
              {textoStatus && ` · ${textoStatus}`}
              {selecionado && ` · ${nomeSelecionado}`}
            </p>
            {!selecionado && (
              <div className="nao-imprimir grid grid-cols-2 gap-1 rounded-xl bg-white p-1 ring-1 ring-mata-100">
                {(
                  [
                    ["grupos", `Agrupado ${d.rotulo.toLowerCase()}`],
                    ["lista", "Lista de locações"],
                  ] as [Visao, string][]
                ).map(([id, r]) => (
                  <button
                    key={id}
                    onClick={() => setVisao(id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${visao === id ? "bg-mata-700 text-white" : "text-stone-600"}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>

          {selecionado ? (
            <Detalhe grupo={grupo} dim={dim} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi rotulo={status === "TODOS" ? "Locações no período" : "Locações no filtro"} valor={totais.movimentos} />
                <Kpi rotulo="Coletar" valor={totais.naRua} tom="vermelho" />
                <Kpi rotulo="Recolhidas" valor={totais.recolhidas} tom="verde" />
                {totais.comAtraso > 0 ? (
                  <Kpi rotulo="Passaram do prazo" valor={totais.comAtraso} tom="vermelho" detalhe={`média ${totais.mediaAtraso} d · maior ${totais.maiorAtraso} d`} />
                ) : (
                  <Kpi rotulo={dim === "cliente" ? "Clientes" : dim === "caixa" ? "Caixas usadas" : "Endereços"} valor={totais.grupos} />
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3">
                <Kpi rotulo="Valor das locações" valor={<span className="text-lg sm:text-2xl">{dinheiro(totais.valor)}</span>} />
                <Kpi rotulo="Recebido" valor={<span className="text-lg sm:text-2xl">{dinheiro(totais.pago)}</span>} tom="verde" />
                <Kpi rotulo="Em aberto" valor={<span className="text-lg sm:text-2xl">{dinheiro(totais.saldo)}</span>} tom="vermelho" />
              </div>

              <div className="nao-imprimir mt-4 flex flex-wrap gap-2">
                <CampoBusca
                  className="min-w-0 flex-1"
                  valor={busca}
                  onChange={setBusca}
                  sugestoes={visao === "lista" ? sugestoesLista : opcoesCombo}
                  placeholder={visao === "lista" ? "Filtrar caixa, cliente ou endereço…" : `Filtrar ${d.singular.toLowerCase()}…`}
                />
                {visao === "lista" && (
                  <div className="w-full sm:w-64">
                    <select className={campo} value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} aria-label="Ordenar por">
                      {ORDENS.map(([id, r]) => (
                        <option key={id} value={id}>
                          Ordenar: {r}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {visao === "lista" ? (
                <ListaLocacoes lista={listaOrdenada} telefone={telefone} />
              ) : (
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
                                {g.naRua > 0 && <span className="text-red-700">{g.naRua} a coletar · </span>}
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
              )}
            </>
          )}
          {pendentes.length > 0 && <p className="mt-3 text-xs text-stone-500">Inclui alterações deste aparelho ainda não sincronizadas.</p>}
        </>
      )}
      {pdf && <JanelaPdf pdf={pdf} onFechar={() => setPdf(null)} />}
    </>
  );
}

/** PDF pronto: enviar pelo WhatsApp (menu de compartilhamento), baixar ou abrir. */
function JanelaPdf({ pdf, onFechar }: { pdf: { arquivo: Blob; nome: string; titulo: string; linhas: number }; onFechar: () => void }) {
  const { aviso } = useUI();
  const compartilhar = podeCompartilharArquivo();
  const kb = Math.max(1, Math.round(pdf.arquivo.size / 1024));
  return (
    <Modal aberto titulo="PDF pronto" onFechar={onFechar}>
      <div className="flex items-center gap-3 rounded-2xl bg-mata-50 p-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-red-600 text-xs font-extrabold text-white">PDF</div>
        <div className="min-w-0">
          <div className="truncate font-semibold text-mata-950">{pdf.nome}</div>
          <div className="text-xs text-stone-500">
            {pdf.titulo} · {pdf.linhas} linha(s) · {kb} KB
          </div>
        </div>
      </div>
      <div className="mt-4 grid gap-2">
        {compartilhar && (
          <button
            className={`${btn.primario} w-full py-3`}
            onClick={async () => {
              try {
                if ((await compartilharPdf(pdf.arquivo, pdf.nome, pdf.titulo)) === "ok") onFechar();
              } catch (e) {
                aviso("Não foi possível compartilhar: " + (e as Error).message + ". Use Baixar PDF.");
              }
            }}
          >
            Enviar no WhatsApp / compartilhar
          </button>
        )}
        <button
          className={`${compartilhar ? btn.secundario : btn.primario} w-full py-3`}
          onClick={() => {
            baixarPdf(pdf.arquivo, pdf.nome);
            aviso("PDF salvo nos downloads.");
          }}
        >
          Baixar PDF
        </button>
        <button className={`${btn.secundario} w-full py-3`} onClick={() => abrirPdf(pdf.arquivo)}>
          Visualizar PDF
        </button>
      </div>
      {!compartilhar && (
        <p className="mt-3 text-xs text-stone-500">Neste aparelho o envio direto não está disponível: baixe o PDF e anexe na conversa do WhatsApp.</p>
      )}
    </Modal>
  );
}

/** Lista plana das locações filtradas: tabela no computador e cartões no celular (e na impressão em tabela). */
function ListaLocacoes({ lista, telefone }: { lista: Movimento[]; telefone: (m: Movimento) => string | null }) {
  if (!lista.length) return <p className="mt-3 rounded-2xl border border-mata-100 bg-white p-6 text-center text-sm text-stone-500">Nenhuma locação neste filtro.</p>;
  return (
    <>
      <p className="mt-3 text-xs text-stone-500">{lista.length} locação(ões)</p>
      {/* Tabela (computador e impressão) */}
      <div className="mt-1 hidden overflow-x-auto rounded-2xl border border-mata-100 bg-white shadow-sm md:block print:block print:overflow-visible print:border-0 print:shadow-none">
        <table className="w-full text-left text-sm">
          <thead className="bg-mata-50 text-[11px] uppercase tracking-wide text-mata-800">
            <tr>
              <th className="px-3 py-2">Caixa</th>
              <th className="px-3 py-2">Cliente</th>
              <th className="px-3 py-2">Endereço</th>
              <th className="px-3 py-2">Entrega</th>
              <th className="px-3 py-2">Prazo</th>
              <th className="px-3 py-2 text-right">Atraso</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2 text-right">Em aberto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {lista.map((m) => {
              const atraso = diasDeAtraso(m);
              const st = statusPrazo(m);
              return (
                <tr key={m.id} className="break-inside-avoid align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-semibold capitalize text-mata-950">{m.caixa}</td>
                  <td className="px-3 py-2">
                    <div className="font-semibold text-mata-950">{m.cliente}</div>
                    {telefone(m) && <div className="text-xs text-stone-500">{telefone(m)}</div>}
                  </td>
                  <td className="max-w-[16rem] px-3 py-2 text-stone-600">{m.endereco || "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2">{formatarData(m.entrega)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{formatarData(m.prazo)}</td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums ${atraso ? "text-red-700" : "text-stone-400"}`}>{atraso ? `${atraso} d` : "—"}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Tag valor={st} />
                      {m.situacao === "RECOLHER" && <Tag valor="RECOLHER" />}
                    </div>
                    {m.recolhida_em && <div className="mt-0.5 text-[11px] text-stone-500">em {formatarData(m.recolhida_em)}</div>}
                  </td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${m.saldo ? "font-semibold text-red-700" : "text-stone-400"}`}>
                    {m.valor == null ? "s/ valor" : m.saldo ? dinheiro(m.saldo) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Cartões (celular) */}
      <div className="mt-1 space-y-2 md:hidden print:hidden">
        {lista.map((m) => {
          const atraso = diasDeAtraso(m);
          return (
            <div key={m.id} className="rounded-2xl border border-mata-100 bg-white p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold capitalize text-mata-950">{m.caixa}</div>
                  <div className="text-sm font-semibold text-mata-900">{m.cliente}</div>
                  {telefone(m) && <div className="text-xs text-stone-500">{telefone(m)}</div>}
                  <div className="text-xs text-stone-600">{m.endereco || "Sem endereço"}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Tag valor={statusPrazo(m)} />
                  {m.situacao === "RECOLHER" && <Tag valor="RECOLHER" />}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2 text-xs">
                <div>
                  <div className="text-stone-500">Entrega</div>
                  <div className="font-semibold">{formatarData(m.entrega)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Prazo</div>
                  <div className="font-semibold">{formatarData(m.prazo)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Atraso</div>
                  <div className={`font-bold ${atraso ? "text-red-700" : ""}`}>{atraso ? `${atraso} dia(s)` : "—"}</div>
                </div>
              </div>
              {(m.saldo || m.recolhida_em) && (
                <div className="mt-1.5 flex justify-between text-xs text-stone-600">
                  <span>{m.recolhida_em ? `Recolhida em ${formatarData(m.recolhida_em)}` : ""}</span>
                  {m.saldo ? <strong className="text-red-700">falta {dinheiro(m.saldo)}</strong> : null}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function Detalhe({ grupo, dim }: { grupo?: GrupoMovimento; dim: Dimensao }) {
  if (!grupo || grupo.movimentos.length === 0) return <Painel>Nenhum movimento no período.</Painel>;
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <Kpi rotulo="Locações" valor={grupo.movimentos.length} />
        <Kpi rotulo="Coletar" valor={grupo.naRua} tom="vermelho" />
        <Kpi rotulo="Recolhidas" valor={grupo.recolhidas} tom="verde" />
      </div>
      <p className="mt-2 text-sm">
        Valor <strong>{dinheiro(grupo.valor)}</strong> · recebido <strong className="text-emerald-700">{dinheiro(grupo.pago)}</strong> · em aberto{" "}
        <strong className="text-red-700">{dinheiro(grupo.saldo)}</strong>
      </p>

      <div className="mt-4 space-y-2">
        {grupo.movimentos.map((m) => {
          const dias = diasComCliente(m);
          const atraso = diasDeAtraso(m);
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
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Tag valor={m.situacao} />
                  {m.situacao !== "RECOLHIDA" && statusPrazo(m) !== "NO PRAZO" && <Tag valor={statusPrazo(m)} />}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2 rounded-xl bg-stone-50 p-2 text-xs">
                <div>
                  <div className="text-stone-500">Entrega</div>
                  <div className="font-semibold">{formatarData(m.entrega)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Recolhida</div>
                  <div className="font-semibold">{m.recolhida_em ? formatarData(m.recolhida_em) : m.situacao === "RECOLHIDA" ? "sem data" : "a coletar"}</div>
                </div>
                <div>
                  <div className="text-stone-500">Prazo</div>
                  <div className="font-semibold">{formatarData(m.prazo)}</div>
                </div>
                <div>
                  <div className="text-stone-500">Dias · atraso</div>
                  <div className="font-semibold">
                    {dias ?? "—"}
                    {atraso ? <span className="text-red-700"> · +{atraso}</span> : null}
                  </div>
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
