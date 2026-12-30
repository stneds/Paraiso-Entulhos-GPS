"use client";

import { useEffect, useMemo, useState } from "react";
import { buscarRecebimentos, useStore, type RecebimentoComLocacao } from "@/lib/store";
import { dinheiro, financeiroLocacao, limitesDoMes, mesAtual, nomeCliente, nomeDoMes, normalizar, soma } from "@/lib/utils";
import { Cabecalho, Kpi } from "@/components/ui";
import { CampoBusca, useSugestoesBusca } from "@/components/forms/Combobox";
import type { Aba, Linha } from "./tipos";
import { InformarPagamento } from "./InformarPagamento";
import { ListaCobrancas } from "./ListaCobrancas";
import { PlanilhaAntiga } from "./PlanilhaAntiga";
import { Recebidos } from "./Recebidos";

export function FinanceiroPage({ filtroInicial }: { filtroInicial: string }) {
  const { locacoes, recebimentos, clientesPorId, materiaisPorLocacao, caixas, pendentes } = useStore();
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
      return {
        l,
        materiais: materiaisPorLocacao.get(l.id) ?? [],
        f: financeiroLocacao(l, recebimentos),
        cliente: nomeCliente(l, clientesPorId),
        telefone: c?.telefone ?? null,
        situacaoCaixa: sit.get(l.id) ?? "LOCADO",
      };
    });
  }, [locacoes, recebimentos, clientesPorId, materiaisPorLocacao, caixas]);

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
        <Kpi
          rotulo="A receber (na rua)"
          valor={<span className="text-xl sm:text-2xl">{dinheiro(t.aReceber)}</span>}
          detalhe={`${pend.length} locação(ões)`}
          onClick={() => setAba("pendentes")}
        />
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

      {aba === "recebidos" && <Recebidos mes={mes} setMes={setMes} lista={recebidos} erro={erroRecebidos} clientesPorId={clientesPorId} />}

      {aba === "planilha" && <PlanilhaAntiga />}

      {pagar && <InformarPagamento linha={pagar} onFechar={() => setPagar(null)} />}
    </>
  );
}
