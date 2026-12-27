"use client";

import { useEffect, useMemo, useState } from "react";
import { buscarRecebimentos, useStore, type RecebimentoComLocacao } from "@/lib/store";
import type { FormaPagamento, Locacao, Pagamento } from "@/lib/types";
import { FORMAS_PAGAMENTO } from "@/lib/types";
import {
  dinheiro,
  financeiroLocacao,
  formatarData,
  hoje,
  isNum,
  limitesDoMes,
  linkWhatsApp,
  mesAnterior,
  mesAtual,
  mesSeguinte,
  nomeCliente,
  nomeDoMes,
  normalizar,
  saldo,
  situacaoFinanceira,
  soma,
  type ResumoFinanceiro,
} from "@/lib/utils";
import { Cabecalho, Kpi, Modal, Tag, Vazio, btn, campo, useUI } from "./ui";
import { CampoBusca, useSugestoesBusca, type Opcao } from "./Combobox";

type Aba = "pendentes" | "inadimplentes" | "recebidos" | "planilha";

interface Linha {
  l: Locacao;
  f: ResumoFinanceiro;
  cliente: string;
  telefone: string | null;
  situacaoCaixa: string;
}

export function FinanceiroPage({ filtroInicial }: { filtroInicial: string }) {
  const { locacoes, recebimentos, clientesPorId, caixas, pendentes } = useStore();
  const sugestoes = useSugestoesBusca();
  const [aba, setAba] = useState<Aba>(["inadimplentes", "recebidos", "planilha"].includes(filtroInicial) ? (filtroInicial as Aba) : "pendentes");
  const [busca, setBusca] = useState("");
  const [pagar, setPagar] = useState<Linha | null>(null);
  const [mes, setMes] = useState(mesAtual());
  const [recebidos, setRecebidos] = useState<RecebimentoComLocacao[] | null>(null);
  const [erroRecebidos, setErroRecebidos] = useState("");

  const linhas = useMemo<Linha[]>(() => {
    const sit = new Map(caixas.map((c) => [c.locacao_id, c.situacao]));
    return locacoes.map((l) => {
      const c = l.cliente_id ? clientesPorId.get(l.cliente_id) : undefined;
      return { l, f: financeiroLocacao(l, recebimentos), cliente: nomeCliente(l, clientesPorId), telefone: c?.telefone ?? null, situacaoCaixa: sit.get(l.id) ?? "LOCADO" };
    });
  }, [locacoes, recebimentos, clientesPorId, caixas]);

  // Na rua e ainda não quitada → pendente. Recolhida com saldo → inadimplente.
  const pend = linhas.filter((x) => x.l.status === "ativa" && !["PAGO", "SEM COBRANÇA"].includes(x.f.situacao));
  const inad = linhas.filter((x) => x.l.status === "encerrada" && (x.f.saldo ?? 0) > 0);

  // Recebimentos do mês (busca no servidor).
  useEffect(() => {
    let vivo = true;
    const { de, ate } = limitesDoMes(mes);
    buscarRecebimentos(de, ate)
      .then((r) => {
        if (!vivo) return;
        setRecebidos(r);
        setErroRecebidos("");
      })
      .catch((e) => vivo && setErroRecebidos((e as Error).message));
    return () => {
      vivo = false;
    };
  }, [mes, pendentes.length, recebimentos.length]);

  const t = {
    aReceber: soma(pend, (x) => x.f.saldo),
    inadimplencia: soma(inad, (x) => x.f.saldo),
    semValor: pend.filter((x) => x.f.valor == null).length,
    recebidoMes: recebidos ? soma(recebidos, (r) => r.valor) : null,
  };

  const filtrar = (l: Linha[]) => {
    const termo = normalizar(busca);
    return l.filter((x) => normalizar(`${x.cliente} ${x.l.caixa_codigo} ${x.l.endereco ?? ""}`).includes(termo));
  };

  const ABAS: { id: Aba; rotulo: string; n?: number }[] = [
    { id: "pendentes", rotulo: "Pendentes", n: pend.length },
    { id: "inadimplentes", rotulo: "Inadimplentes", n: inad.length },
    { id: "recebidos", rotulo: "Recebidos" },
    { id: "planilha", rotulo: "Planilha antiga" },
  ];

  return (
    <>
      <Cabecalho titulo="Financeiro" descricao="Calculado a partir das locações: cada caixa locada gera o valor a receber." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="A receber (na rua)" valor={<span className="text-xl sm:text-2xl">{dinheiro(t.aReceber)}</span>} detalhe={`${pend.length} locação(ões)`} onClick={() => setAba("pendentes")} />
        <Kpi
          rotulo="Inadimplência"
          valor={<span className="text-xl sm:text-2xl">{dinheiro(t.inadimplencia)}</span>}
          detalhe={`${inad.length} recolhida(s) sem pagamento`}
          tom="vermelho"
          onClick={() => setAba("inadimplentes")}
        />
        <Kpi
          rotulo={`Recebido em ${nomeDoMes(mes).split(" ")[0].toLowerCase()}`}
          valor={<span className="text-xl sm:text-2xl">{t.recebidoMes == null ? "…" : dinheiro(t.recebidoMes)}</span>}
          tom="verde"
          onClick={() => setAba("recebidos")}
        />
        <Kpi rotulo="Sem valor informado" valor={t.semValor} detalhe="Locações na rua" tom="amarelo" onClick={() => setAba("pendentes")} />
      </div>

      <div className="-mx-1 my-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {ABAS.map((a) => (
          <button
            key={a.id}
            onClick={() => setAba(a.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${aba === a.id ? "bg-mata-700 text-white" : "bg-white text-stone-600 ring-1 ring-mata-100"}`}
          >
            {a.rotulo}
            {a.n != null && <span className={`ml-1.5 rounded-full px-1.5 text-xs ${aba === a.id ? "bg-white/20" : "bg-mata-50"}`}>{a.n}</span>}
          </button>
        ))}
      </div>

      {(aba === "pendentes" || aba === "inadimplentes") && (
        <>
          <CampoBusca className="mb-3" valor={busca} onChange={setBusca} sugestoes={sugestoes} placeholder="Buscar cliente ou caixa" />
          <ListaCobrancas linhas={filtrar(aba === "pendentes" ? pend : inad)} inadimplente={aba === "inadimplentes"} onPagar={setPagar} />
        </>
      )}

      {aba === "recebidos" && (
        <Recebidos mes={mes} setMes={setMes} lista={recebidos} erro={erroRecebidos} clientesPorId={clientesPorId} />
      )}

      {aba === "planilha" && <PlanilhaAntiga />}

      {pagar && <InformarPagamento linha={pagar} onFechar={() => setPagar(null)} />}
    </>
  );
}

function ListaCobrancas({ linhas, inadimplente, onPagar }: { linhas: Linha[]; inadimplente: boolean; onPagar: (l: Linha) => void }) {
  if (!linhas.length) return <Vazio>{inadimplente ? "Nenhuma caixa recolhida com pagamento em aberto." : "Nenhuma locação pendente de pagamento."}</Vazio>;
  const ordenadas = [...linhas].sort((a, b) =>
    inadimplente ? (a.l.recolhida_em ?? "").localeCompare(b.l.recolhida_em ?? "") : (a.l.prazo ?? "9999").localeCompare(b.l.prazo ?? "9999"),
  );
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {ordenadas.map((x) => {
        const whats = inadimplente && x.telefone && x.f.saldo
          ? linkWhatsApp(
              x.telefone,
              `Olá, ${x.cliente}! Aqui é da Paraíso Entulho. Consta em aberto o valor de ${dinheiro(x.f.saldo)} referente à ${x.l.caixa_codigo}, entregue em ${formatarData(x.l.entrega)}. Pode nos confirmar o pagamento?`,
            )
          : null;
        return (
          <article key={x.l.id} className={`flex flex-col rounded-2xl border bg-white p-4 shadow-sm ${inadimplente ? "border-red-100" : "border-mata-100"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="break-words font-bold text-mata-950">{x.cliente}</div>
                <div className="text-sm capitalize text-stone-600">{x.l.caixa_codigo}</div>
              </div>
              <Tag valor={inadimplente ? "INADIMPLENTE" : x.f.situacao} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2.5 text-xs">
              <div>
                <div className="text-stone-500">Entrega</div>
                <div className="font-semibold">{formatarData(x.l.entrega)}</div>
              </div>
              <div>
                <div className="text-stone-500">{inadimplente ? "Coleta" : "Prazo"}</div>
                <div className="font-semibold">{formatarData(inadimplente ? x.l.recolhida_em : x.l.prazo)}</div>
              </div>
              <div>
                <div className="text-stone-500">{x.f.pago > 0 ? "Pago" : "Valor"}</div>
                <div className="font-semibold">{x.f.pago > 0 ? `${dinheiro(x.f.pago)} de ${dinheiro(x.f.valor)}` : dinheiro(x.f.valor)}</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <div className="text-sm">
                {x.f.saldo == null ? (
                  <span className="font-semibold text-amber-700">Valor não informado</span>
                ) : (
                  <>
                    Pendente: <strong className="tabular-nums text-red-700">{dinheiro(x.f.saldo)}</strong>
                  </>
                )}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {whats && (
                <a className={`${btn.secundario} flex-1 py-2`} href={whats} target="_blank" rel="noopener noreferrer">
                  Cobrar no WhatsApp
                </a>
              )}
              <button className={`${btn.primario} flex-1 py-2`} onClick={() => onPagar(x)}>
                Informar pagamento
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function InformarPagamento({ linha, onFechar }: { linha: Linha; onFechar: () => void }) {
  const { registrarRecebimento } = useStore();
  const { aviso } = useUI();
  const semValor = linha.f.valor == null;
  const [f, setF] = useState({
    valorCaixa: "",
    data: hoje(),
    valor: linha.f.saldo ? String(linha.f.saldo) : "",
    forma: "" as FormaPagamento | "",
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    try {
      const valorCaixa = semValor ? Number(f.valorCaixa) : linha.f.valor!;
      if (semValor && (f.valorCaixa === "" || !Number.isFinite(valorCaixa) || valorCaixa <= 0)) throw new Error("Informe o valor da caixa.");
      const v = Number(f.valor);
      if (f.valor === "" || !Number.isFinite(v) || v <= 0) throw new Error("Informe o valor pago.");
      if (!f.data) throw new Error("Informe a data do pagamento.");
      if (!f.forma) throw new Error("Escolha a forma de pagamento.");
      if (linha.f.pago + v > valorCaixa + 0.005) throw new Error(`O valor passa do que falta receber (${dinheiro(Math.max(0, valorCaixa - linha.f.pago))}).`);
      setSalvando(true);
      await registrarRecebimento(linha.l.id, { data: f.data, valor: v, forma: f.forma }, semValor ? valorCaixa : undefined);
      const quitou = linha.f.pago + v >= valorCaixa - 0.005;
      aviso((quitou ? "Pagamento registrado. Locação quitada." : "Pagamento parcial registrado.") + (navigator.onLine ? "" : " Será enviado ao voltar a internet."));
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const rot = "flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900";
  return (
    <Modal aberto titulo="Informar pagamento" onFechar={onFechar}>
      <form onSubmit={salvar} className="grid grid-cols-2 gap-3" noValidate>
        <div className="col-span-2 rounded-xl bg-mata-50 p-3 text-sm">
          <div className="font-bold text-mata-950">{linha.cliente}</div>
          <div className="capitalize text-stone-600">
            {linha.l.caixa_codigo} · entregue em {formatarData(linha.l.entrega)}
            {linha.l.recolhida_em && ` · coletada em ${formatarData(linha.l.recolhida_em)}`}
          </div>
          {!semValor && (
            <div className="mt-1">
              Valor {dinheiro(linha.f.valor)} · já pago {dinheiro(linha.f.pago)} · <strong className="text-red-700">falta {dinheiro(linha.f.saldo)}</strong>
            </div>
          )}
        </div>
        {semValor && (
          <label className={`${rot} col-span-2`}>
            Valor da caixa (R$) *
            <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" value={f.valorCaixa} onChange={(e) => setF({ ...f, valorCaixa: e.target.value, valor: f.valor || e.target.value })} autoFocus />
          </label>
        )}
        <label className={rot}>
          Data do pagamento *
          <input className={campo} type="date" value={f.data} max={hoje()} onChange={(e) => setF({ ...f, data: e.target.value })} />
        </label>
        <label className={rot}>
          Valor pago (R$) *
          <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
        </label>
        <label className={`${rot} col-span-2`}>
          Forma de pagamento *
          <select className={campo} value={f.forma} onChange={(e) => setF({ ...f, forma: e.target.value as FormaPagamento })}>
            <option value="">Selecione…</option>
            {FORMAS_PAGAMENTO.map((fp) => (
              <option key={fp}>{fp}</option>
            ))}
          </select>
        </label>
        {erro && <p className="col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="col-span-2 mt-1 flex gap-2">
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
            Cancelar
          </button>
          <button className={`${btn.primario} flex-1 sm:flex-none`} disabled={salvando}>
            {salvando ? "Salvando…" : "Confirmar pagamento"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Recebidos({
  mes,
  setMes,
  lista,
  erro,
  clientesPorId,
}: {
  mes: string;
  setMes: (m: string) => void;
  lista: RecebimentoComLocacao[] | null;
  erro: string;
  clientesPorId: ReturnType<typeof useStore>["clientesPorId"];
}) {
  const porForma = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of lista ?? []) m.set(r.forma, (m.get(r.forma) ?? 0) + r.valor);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [lista]);

  return (
    <>
      <div className="mb-3 flex gap-2">
        <button type="button" className={`${btn.secundario} px-3`} onClick={() => setMes(mesAnterior(mes))} aria-label="Mês anterior">
          ‹
        </button>
        <input className={campo} type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
        <button type="button" className={`${btn.secundario} px-3`} onClick={() => setMes(mesSeguinte(mes))} aria-label="Próximo mês">
          ›
        </button>
      </div>
      {erro ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{erro}</p>
      ) : !lista ? (
        <p className="py-6 text-center text-sm text-stone-500">Carregando…</p>
      ) : lista.length === 0 ? (
        <Vazio>Nenhum pagamento recebido em {nomeDoMes(mes).toLowerCase()}.</Vazio>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {porForma.map(([forma, v]) => (
              <span key={forma} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-mata-900 ring-1 ring-mata-100">
                {forma}: {dinheiro(v)}
              </span>
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl border border-mata-100 bg-white shadow-sm">
            <ul className="divide-y divide-stone-100">
              {lista.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-mata-950">{r.locacoes ? nomeCliente(r.locacoes, clientesPorId) : "—"}</div>
                    <div className="mt-0.5 text-xs capitalize text-stone-500">
                      {formatarData(r.data)} · {r.locacoes?.caixa_codigo ?? "—"} · {r.forma.toLowerCase()}
                    </div>
                  </div>
                  <div className="shrink-0 font-bold tabular-nums text-emerald-700">{dinheiro(r.valor)}</div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}

/** Registros que vieram da planilha antes da integração (só consulta e ajuste). */
function PlanilhaAntiga() {
  const { pagamentos } = useStore();
  const [form, setForm] = useState<Pagamento | null>(null);
  const [busca, setBusca] = useState("");
  const lista = pagamentos.filter((p) => normalizar(p.cliente + " " + (p.obs || "")).includes(normalizar(busca)));
  const sugestoes = useMemo<Opcao[]>(() => [...new Set(pagamentos.map((p) => p.cliente))].map((nome) => ({ valor: nome, rotulo: nome })), [pagamentos]);
  return (
    <>
      <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Registros da planilha anterior, por cliente. Novos pagamentos são lançados nas locações (abas Pendentes e Inadimplentes).
      </p>
      <CampoBusca className="mb-3" valor={busca} onChange={setBusca} sugestoes={sugestoes} placeholder="Buscar cliente" rotuloAcessivel="Buscar cliente" />
      {lista.length === 0 ? (
        <Vazio>Nenhum registro.</Vazio>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-mata-100 bg-white shadow-sm">
          <ul className="divide-y divide-stone-100">
            {lista.map((p) => (
              <li key={p.id}>
                <button onClick={() => setForm(p)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-mata-50/50">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-mata-950">{p.cliente}</div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      {p.quantidade ?? "—"} locação(ões) · pagamento {formatarData(p.data_pagamento)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Tag valor={situacaoFinanceira(p)} />
                    <div className="mt-1 text-xs tabular-nums text-stone-600">{isNum(p.devido) ? `${dinheiro(p.pago ?? 0)} / ${dinheiro(p.devido)}` : "sem valor"}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {form && <PagamentoAntigoForm pagamento={form} onFechar={() => setForm(null)} />}
    </>
  );
}

function PagamentoAntigoForm({ pagamento, onFechar }: { pagamento: Pagamento; onFechar: () => void }) {
  const { salvarPagamento, excluirPagamento, perfil } = useStore();
  const { aviso, confirmar } = useUI();
  const s = (v: number | null | undefined) => (v == null ? "" : String(v));
  const [f, setF] = useState({ devido: s(pagamento.devido), pago: s(pagamento.pago), data_pagamento: pagamento.data_pagamento ?? "", obs: pagamento.obs ?? "" });
  const [erro, setErro] = useState("");
  const num = (v: string) => (v === "" ? null : Number(v));
  const previsto = saldo({ ...pagamento, devido: num(f.devido), pago: num(f.pago) });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    try {
      for (const k of ["devido", "pago"] as const) if (f[k] !== "" && (isNaN(Number(f[k])) || Number(f[k]) < 0)) throw new Error("Valores devem ser números positivos.");
      await salvarPagamento(pagamento.id, { ...pagamento, devido: num(f.devido), pago: num(f.pago), data_pagamento: f.data_pagamento || null, obs: f.obs.trim() || null });
      aviso("Registro salvo.");
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  async function excluir() {
    if (!(await confirmar(`Excluir o registro antigo de ${pagamento.cliente}?`, { confirmar: "Excluir", perigo: true }))) return;
    await excluirPagamento(pagamento.id);
    aviso("Registro excluído.");
    onFechar();
  }

  const rot = "flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900";
  return (
    <Modal aberto titulo={pagamento.cliente} onFechar={onFechar}>
      <form onSubmit={salvar} className="grid grid-cols-2 gap-3">
        <label className={rot}>
          Valor a receber (R$)
          <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" value={f.devido} onChange={(e) => setF({ ...f, devido: e.target.value })} />
        </label>
        <label className={rot}>
          Valor pago (R$)
          <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" value={f.pago} onChange={(e) => setF({ ...f, pago: e.target.value })} />
        </label>
        <label className={`${rot} col-span-2`}>
          Data de pagamento
          <input className={campo} type="date" value={f.data_pagamento} onChange={(e) => setF({ ...f, data_pagamento: e.target.value })} />
        </label>
        <div className="col-span-2 rounded-xl bg-stone-50 px-3 py-2 text-sm">
          Saldo: <strong className="tabular-nums">{dinheiro(previsto)}</strong>
        </div>
        <label className={`${rot} col-span-2`}>
          Observações
          <textarea className={`${campo} min-h-16`} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} />
        </label>
        {erro && <p className="col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="col-span-2 flex flex-wrap gap-2">
          {perfil?.papel === "admin" && (
            <button type="button" className={btn.perigo} onClick={excluir}>
              Excluir
            </button>
          )}
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
            Cancelar
          </button>
          <button className={`${btn.primario} flex-1 sm:flex-none`}>Salvar</button>
        </div>
      </form>
    </Modal>
  );
}
