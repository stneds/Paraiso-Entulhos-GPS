"use client";

import { useEffect, useMemo, useState } from "react";
import { buscarLocacoes, useStore } from "@/lib/store";
import type { LocacaoComRecebimentos } from "@/lib/types";
import {
  agrupar,
  casaTipo,
  detalheCobranca,
  quantidadeTexto,
  resumoMateriais,
  ehTroca,
  ROTULO_TIPO_RELATORIO,
  TIPOS_RELATORIO,
  type TipoRelatorio,
  casaStatus,
  diasDeAtraso,
  statusPrazo,
  ROTULO_STATUS,
  STATUS_ATUAIS,
  STATUS_RELATORIO,
  type StatusRelatorio,
  ROTULO_TIPO,
  dinheiro,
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
  type Movimento,
} from "@/lib/utils";
import { Cabecalho, Kpi, Painel, btn, campo, useUI } from "@/components/ui";
import { CampoBusca, Combobox, type Opcao } from "@/components/forms/Combobox";
import { gerarPdf, nomeArquivo, type RelatorioPdf } from "@/lib/pdf";
import { Detalhe } from "./DetalheGrupo";
import { JanelaPdf } from "./JanelaPdf";
import { ResumoMateriais } from "./ResumoMateriais";
import { ListaLocacoes } from "./ListaLocacoes";
import { ORDENS, type Ordem, ordenar } from "./ordenacao";

const DIMENSOES: { id: Dimensao; rotulo: string; singular: string }[] = [
  { id: "cliente", rotulo: "Por cliente", singular: "Cliente" },
  { id: "caixa", rotulo: "Por caixa", singular: "Caixa" },
  { id: "endereco", rotulo: "Por endereço", singular: "Endereço" },
];

type TipoPeriodo = "mes" | "intervalo" | "tudo";

type Visao = "grupos" | "lista";

export function RelatoriosPage() {
  const { caixas, locacoes, canceladas, recebimentos, clientesPorId, materiaisPorLocacao, pendentes, ultimaAtualizacao } = useStore();
  const { aviso } = useUI();
  const [dim, setDim] = useState<Dimensao>("cliente");
  const [tipo, setTipo] = useState<TipoPeriodo>("mes");
  const [mes, setMes] = useState(mesAtual());
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [selecionado, setSelecionado] = useState("");
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState<StatusRelatorio>("TODOS");
  const [tipoLocacao, setTipoLocacao] = useState<TipoRelatorio>("TODOS");
  const [visao, setVisao] = useState<Visao>("grupos");
  const [ordem, setOrdem] = useState<Ordem>("atraso");

  const periodo = tipo === "mes" ? limitesDoMes(mes) : tipo === "intervalo" ? { de, ate } : { de: "", ate: "" };
  const datasInvalidas = !!(periodo.de && periodo.ate && periodo.de > periodo.ate);
  const textoPeriodo =
    tipo === "mes"
      ? nomeDoMes(mes)
      : tipo === "intervalo"
        ? `${formatarData(de) === "—" ? "início" : formatarData(de)} a ${formatarData(ate) === "—" ? "hoje" : formatarData(ate)}`
        : "Todo o histórico";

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
    const lista = locacoes.map((l) => paraMovimento(l, recebimentos, clientesPorId, materiaisPorLocacao.get(l.id) ?? [], sit.get(l.id)));
    // "canceladas": cancelamento feito neste aparelho que ainda não chegou ao servidor.
    for (const l of doServidor ?? [])
      if (!locais.has(l.id) && !canceladas.has(l.id)) lista.push(paraMovimento(l, l.recebimentos, clientesPorId, l.locacao_materiais ?? [], sit.get(l.id)));
    return lista.filter((m) => m !== null).sort((a, b) => (b.entrega || "").localeCompare(a.entrega || ""));
  }, [caixas, locacoes, canceladas, recebimentos, clientesPorId, materiaisPorLocacao, doServidor]);
  const noPeriodoTodos = useMemo(() => (datasInvalidas ? [] : todos.filter((m) => noPeriodo(m, periodo.de, periodo.ate))), [todos, periodo.de, periodo.ate, datasInvalidas]);
  const doPeriodo = useMemo(() => noPeriodoTodos.filter((m) => casaTipo(m, tipoLocacao)), [noPeriodoTodos, tipoLocacao]);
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
    () =>
      opcoes.map((g) => ({
        valor: g.chave,
        rotulo: g.nome,
        detalhe: `${g.movimentos.length} locação(ões) no período${g.naRua ? ` · ${g.naRua} a coletar` : ""}`,
      })),
    [opcoes],
  );
  const sugestoesLista = useMemo<Opcao[]>(() => {
    const vistos = new Map<string, Opcao>();
    for (const m of filtrados) {
      if (!vistos.has("cx" + m.caixa))
        vistos.set("cx" + m.caixa, {
          valor: "cx" + m.caixa,
          rotulo: m.caixa,
          detalhe: "Caixa",
        });
      if (!vistos.has("cl" + m.cliente))
        vistos.set("cl" + m.cliente, {
          valor: "cl" + m.cliente,
          rotulo: m.cliente,
          detalhe: "Cliente",
        });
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
    valorMateriais: filtrados.reduce((a, m) => a + m.valorMateriais, 0),
    trocas: filtrados.filter(ehTroca).length,
    valorTrocas: filtrados.reduce((a, m) => a + (ehTroca(m) ? (m.valor ?? 0) : 0), 0),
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
  const textoTipo = tipoLocacao === "TODOS" ? "" : ROTULO_TIPO_RELATORIO[tipoLocacao];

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
  const [pdf, setPdf] = useState<{
    arquivo: Blob;
    nome: string;
    titulo: string;
    linhas: number;
  } | null>(null);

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
    if (textoTipo) detalhes.push(`Tipo: ${textoTipo.toLowerCase()}`);
    if (grupo && textoStatus) detalhes.push(`Status: ${textoStatus}`);
    if (busca && !grupo) detalhes.push(`Filtro: "${busca}"`);
    if (listaPlana) detalhes.push(`Ordenado por: ${ORDENS.find(([id]) => id === ordem)![1].toLowerCase()}`);

    const base = grupo
      ? {
          movimentos: grupo.movimentos.length,
          naRua: grupo.naRua,
          recolhidas: grupo.recolhidas,
          trocas: grupo.trocas,
          valorTrocas: grupo.valorTrocas,
          valorMateriais: grupo.valorMateriais,
          valor: grupo.valor,
          pago: grupo.pago,
          saldo: grupo.saldo,
        }
      : totais;
    const atrasosPdf = (listaPlana ?? filtrados).map(diasDeAtraso).filter((x): x is number => x != null && x > 0);
    const resumo = [
      {
        rotulo: "Locações",
        valor: String(listaPlana ? listaPlana.length : base.movimentos),
      },
      { rotulo: "Coletar", valor: String(base.naRua) },
      { rotulo: "Recolhidas", valor: String(base.recolhidas) },
      ...(base.trocas
        ? [
            { rotulo: "Trocas", valor: String(base.trocas) },
            { rotulo: "Valor das trocas", valor: dinheiro(base.valorTrocas) },
          ]
        : []),
      ...(atrasosPdf.length
        ? [
            {
              rotulo: "Passaram do prazo",
              valor: String(atrasosPdf.length),
              alerta: true,
            },
            {
              rotulo: "Atraso médio / maior",
              valor: `${Math.round(atrasosPdf.reduce((a, x) => a + x, 0) / atrasosPdf.length)} d / ${Math.max(...atrasosPdf)} d`,
              alerta: true,
            },
          ]
        : []),
      ...(base.valorMateriais ? [{ rotulo: "Materiais", valor: dinheiro(base.valorMateriais) }] : []),
      { rotulo: "Recebido", valor: dinheiro(base.pago) },
      {
        rotulo: "Em aberto",
        valor: dinheiro(base.saldo),
        alerta: base.saldo > 0,
      },
    ];

    let conteudo: Pick<RelatorioPdf, "colunas" | "linhas" | "destacar" | "paisagem" | "rodapeTabela">;
    if (listaPlana) {
      conteudo = {
        paisagem: true,
        colunas: [
          { titulo: "Caixa", largura: 20 },
          { titulo: "Tipo", largura: 18 },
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
            ROTULO_TIPO[m.tipo].replace(" caixa)", ")"),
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
          if (c === 8) return (diasDeAtraso(m) ?? 0) > 0;
          if (c === 9) return statusPrazo(m) === "VENCIDO";
          if (c === 10) return (m.saldo ?? 0) > 0;
          return false;
        },
      };
    } else {
      // Por cliente, mostra também quantas trocas ele fez e quanto somam.
      const porCliente = dim === "cliente";
      const trocas = (n: number, v: number) => (porCliente ? [String(n), v ? dinheiro(v) : "-"] : []);
      conteudo = {
        paisagem: porCliente,
        colunas: [
          { titulo: d.singular },
          { titulo: "Locações", alinhar: "right", largura: 20 },
          { titulo: "Coletar", alinhar: "right", largura: 17 },
          { titulo: "Recolhidas", alinhar: "right", largura: 21 },
          ...(porCliente
            ? [
                { titulo: "Trocas", alinhar: "right" as const, largura: 18 },
                { titulo: "Valor das trocas", alinhar: "right" as const, largura: 30 },
              ]
            : []),
          { titulo: "Recebido", alinhar: "right", largura: 26 },
          { titulo: "Em aberto", alinhar: "right", largura: 26 },
        ],
        linhas: listaGrupos.map((g) => [
          g.nome,
          String(g.movimentos.length),
          String(g.naRua),
          String(g.recolhidas),
          ...trocas(g.trocas, g.valorTrocas),
          g.pago ? dinheiro(g.pago) : "-",
          g.saldo ? dinheiro(g.saldo) : "-",
        ]),
        destacar: (i, c) => c === (porCliente ? 7 : 5) && listaGrupos[i].saldo > 0,
        rodapeTabela: [
          `Total (${listaGrupos.length})`,
          String(listaGrupos.reduce((a, g) => a + g.movimentos.length, 0)),
          String(listaGrupos.reduce((a, g) => a + g.naRua, 0)),
          String(listaGrupos.reduce((a, g) => a + g.recolhidas, 0)),
          ...trocas(
            listaGrupos.reduce((a, g) => a + g.trocas, 0),
            listaGrupos.reduce((a, g) => a + g.valorTrocas, 0),
          ),
          dinheiro(listaGrupos.reduce((a, g) => a + g.pago, 0)),
          dinheiro(listaGrupos.reduce((a, g) => a + g.saldo, 0)),
        ],
      };
    }
    // Com material no relatório: a conta de cada locação e o total de cada material.
    const incluidos = listaPlana ?? listaGrupos.flatMap((g) => g.movimentos);
    const porMaterial = resumoMateriais(incluidos);
    const extras: RelatorioPdf["extras"] = porMaterial.length
      ? [
          {
            titulo: "Resumo por material",
            colunas: [
              { titulo: "Material" },
              { titulo: "Quantidade", alinhar: "right", largura: 40 },
              { titulo: "Locações", alinhar: "right", largura: 24 },
              { titulo: "Total", alinhar: "right", largura: 30 },
            ],
            linhas: porMaterial.map((m) => [m.nome, `${quantidadeTexto(m.quantidade)} ${m.unidade}`, String(m.locacoes), dinheiro(m.total)]),
          },
          {
            titulo: "Cobrança de cada locação",
            colunas: [
              { titulo: "Cliente", largura: 45 },
              { titulo: "Entrega", largura: 20, alinhar: "center" },
              { titulo: "Caixa + materiais" },
              { titulo: "Recebido", alinhar: "right", largura: 25 },
              { titulo: "Em aberto", alinhar: "right", largura: 25 },
            ],
            linhas: incluidos.map((m) => [
              m.cliente,
              formatarData(m.entrega),
              detalheCobranca(m.caixa, m.valorCaixa, m.materiais, m.valor),
              m.pago ? dinheiro(m.pago) : "-",
              m.saldo ? dinheiro(m.saldo) : "-",
            ]),
          },
        ]
      : undefined;
    if (!conteudo.linhas.length) return aviso("Nada para gerar com estes filtros.");

    setGerando(true);
    try {
      const arquivo = await gerarPdf({ titulo, detalhes, resumo, ...conteudo, extras });
      const nome = nomeArquivo(
        "paraiso",
        status !== "TODOS" ? ROTULO_STATUS[status] : tipoLocacao === "TROCAS" ? "trocas" : "locacoes",
        grupo?.nome ?? "",
        tipo === "mes" ? mes : hoje(),
      );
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
          <div className="mb-1.5 text-[13px] font-semibold text-mata-900">Tipo</div>
          <div className="-mx-1 flex flex-wrap gap-1.5 px-1">
            {TIPOS_RELATORIO.map((t) => (
              <button
                key={t}
                onClick={() => setTipoLocacao(t)}
                aria-pressed={tipoLocacao === t}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${tipoLocacao === t ? "bg-mata-700 text-white" : "bg-white text-stone-600 ring-1 ring-mata-100"}`}
              >
                {ROTULO_TIPO_RELATORIO[t]}
                <span className={`ml-1.5 rounded-full px-1.5 tabular-nums ${tipoLocacao === t ? "bg-white/20" : "bg-mata-50"}`}>
                  {noPeriodoTodos.filter((m) => casaTipo(m, t)).length}
                </span>
              </button>
            ))}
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
              {textoTipo && ` · ${textoTipo}`}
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
              {totais.valorMateriais > 0 && (
                <p className="mt-2 text-sm">
                  Caixas <strong>{dinheiro(totais.valor - totais.valorMateriais)}</strong> · materiais <strong>{dinheiro(totais.valorMateriais)}</strong>
                </p>
              )}
              {totais.trocas > 0 && (
                <p className="mt-2 text-sm">
                  Trocas <strong>{totais.trocas}</strong> · valor das trocas <strong>{dinheiro(totais.valorTrocas)}</strong>
                </p>
              )}
              <ResumoMateriais movimentos={filtrados} />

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
                              {g.trocas > 0 && (
                                <div className="mt-0.5 text-xs font-semibold text-violet-800">
                                  {g.trocas} troca(s) · {dinheiro(g.valorTrocas)}
                                </div>
                              )}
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
