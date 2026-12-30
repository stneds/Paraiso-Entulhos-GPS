"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import type { Caixa, FormaPagamento } from "@/lib/types";
import { FORMAS_PAGAMENTO } from "@/lib/types";
import { dinheiro, estaDisponivel, financeiroLocacao, formatarData, hoje, listaMateriais, somarDias, valorDaCaixa } from "@/lib/utils";
import { Modal, btn, campo, useUI } from "@/components/ui";
import { Combobox } from "@/components/forms/Combobox";
import { Campo, PRAZO_PADRAO_DIAS, Secao } from "./LocacaoForm";
import { MateriaisSecao, ResumoValores, totalLinhas, validarLinhas, type LinhaMaterial } from "./MateriaisSecao";

type Modo = "outra" | "mesma";

/** Troca paga: recolhe a caixa cheia e deixa outra (ou a mesma, vazia) com o mesmo cliente e endereço. */
export function TrocarCaixa({ caixa, onFechar }: { caixa: Caixa; onFechar: () => void }) {
  const { caixas, recebimentos, trocarCaixa } = useStore();
  const { aviso, confirmar } = useUI();
  const atual = caixa.locacao;
  const fin = atual ? financeiroLocacao(atual, recebimentos) : null;

  const valorCaixaAtual = atual ? valorDaCaixa(atual) : null;

  const [escolha, setEscolha] = useState<Modo | null>(null);
  const [novaId, setNovaId] = useState<string | null>(null);
  const [f, setF] = useState(() => ({
    coleta: hoje(),
    entrega: hoje(),
    prazo: somarDias(hoje(), PRAZO_PADRAO_DIAS),
    // Só o valor da caixa: os materiais da locação anterior ficam nela.
    valor: valorCaixaAtual ? String(valorCaixaAtual) : "",
    obs: "",
    pagData: "",
    pagValor: "",
    pagForma: "" as FormaPagamento | "",
  }));
  const [linhas, setLinhas] = useState<LinhaMaterial[]>([]);
  const [prazoEditado, setPrazoEditado] = useState(false);
  const [erro, setErro] = useState("");
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  // A lista acompanha os outros aparelhos: caixa que saiu do pátio some e deixa de estar escolhida.
  const disponiveis = useMemo(() => caixas.filter((c) => estaDisponivel(c) && c.id !== caixa.id), [caixas, caixa.id]);
  const opcoes = useMemo(() => disponiveis.map((c) => ({ valor: c.id, rotulo: c.codigo })), [disponiveis]);
  const temDisponivel = disponiveis.length > 0;
  const recomendado: Modo = temDisponivel ? "outra" : "mesma";
  const modo: Modo = temDisponivel ? (escolha ?? recomendado) : "mesma";
  const nova = modo === "mesma" ? caixa : disponiveis.find((c) => c.id === novaId);

  const valorNum = f.valor === "" ? null : Number(f.valor);
  const totalMateriais = totalLinhas(linhas);
  const pagNum = f.pagValor === "" ? 0 : Number(f.pagValor);
  const valorOk = valorNum != null && Number.isFinite(valorNum) && valorNum > 0;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setTentou(true);
    try {
      if (!atual) throw new Error("Esta caixa não tem locação para trocar.");
      if (!nova) throw new Error("Escolha a caixa que vai ficar com o cliente.");
      if (!f.coleta) throw new Error("Informe a data da coleta.");
      if (f.coleta > hoje()) throw new Error("A data da coleta não pode ser futura.");
      if (atual.entrega && f.coleta < atual.entrega) throw new Error(`A coleta não pode ser anterior à entrega da caixa (${formatarData(atual.entrega)}).`);
      if (!f.entrega) throw new Error("Informe a data de entrega.");
      if (f.entrega < f.coleta) throw new Error("A nova entrega não pode ser anterior à coleta.");
      if (f.prazo && f.prazo < f.entrega) throw new Error("O prazo final não pode ser anterior à entrega.");
      if (valorNum == null || !valorOk) throw new Error("Informe o valor da troca.");
      const materiais = validarLinhas(linhas, valorNum);
      const total = Math.round((valorNum + totalMateriais) * 100) / 100;

      const temPagamento = f.pagValor !== "" || f.pagData !== "" || f.pagForma !== "";
      if (temPagamento) {
        if (!Number.isFinite(pagNum) || pagNum <= 0) throw new Error("Informe o valor pago.");
        if (!f.pagData) throw new Error("Informe a data do pagamento.");
        if (!f.pagForma) throw new Error("Escolha a forma de pagamento.");
        if (pagNum > total + 0.005) throw new Error(`O valor pago passa do ${linhas.length ? "total" : "valor"} da troca (${dinheiro(total)}).`);
      }

      const resumo = (
        <Resumo caixa={caixa} nova={nova} coleta={f.coleta} entrega={f.entrega} prazo={f.prazo} valor={valorNum} linhas={linhas} total={total} pago={temPagamento ? pagNum : 0} />
      );
      if (!(await confirmar(resumo, { confirmar: "Confirmar troca", voltar: "Voltar" }))) return;

      setSalvando(true);
      const enviada = await trocarCaixa({
        locacao_id: atual.id,
        nova_caixa_id: nova.id,
        // Hoje: hora exata. Dia anterior: meio-dia em Teresina (UTC-3).
        coletada_em: f.coleta === hoje() ? new Date().toISOString() : `${f.coleta}T12:00:00-03:00`,
        entrega: f.entrega,
        prazo: f.prazo || null,
        valor_caixa: valorNum,
        materiais,
        obs: f.obs.trim() || null,
        pagamento: temPagamento ? { id: crypto.randomUUID(), data: f.pagData, valor: pagNum, forma: f.pagForma as FormaPagamento } : null,
      });
      aviso(
        `Troca registrada: ${nova.id === caixa.id ? `mesma ${caixa.codigo}` : `${caixa.codigo} → ${nova.codigo}`}.` +
          (enviada ? "" : " Salvo no celular; será enviado ao voltar a internet."),
      );
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto titulo={`Trocar · ${caixa.codigo}`} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-4" noValidate>
        <div className="rounded-2xl border border-mata-100 bg-mata-50 p-3 text-sm text-mata-900">
          <div className="text-xs font-bold uppercase tracking-wide text-mata-700">Está com o cliente</div>
          <div className="mt-1 font-bold capitalize">{caixa.codigo}</div>
          <div className="font-semibold">{caixa.cliente || "Cliente não informado"}</div>
          <div>{caixa.endereco || "Endereço não informado"}</div>
          <div className="mt-1 text-xs">Entregue em {formatarData(caixa.entrega)}</div>
        </div>

        {fin && fin.valor == null && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            A locação atual está <strong>sem valor</strong>. Depois da troca ela sai do Financeiro sem ser cobrada. Se há algo a cobrar, volte e informe o valor em “Editar” antes
            de trocar.
          </p>
        )}
        {fin && !!fin.saldo && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Ainda falta receber <strong>{dinheiro(fin.saldo)}</strong> da locação atual. Esse valor continua no Financeiro, separado da cobrança da troca.
          </p>
        )}

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-[13px] font-semibold text-mata-900">Qual caixa fica com o cliente? *</legend>
          <Opcao marcado={modo === "outra"} onEscolher={() => setEscolha("outra")} titulo="Outra caixa" recomendada={recomendado === "outra"} desabilitada={!temDisponivel}>
            {temDisponivel ? "Leva uma caixa do pátio e recolhe a atual." : "Nenhuma caixa disponível no pátio"}
          </Opcao>
          <Opcao marcado={modo === "mesma"} onEscolher={() => setEscolha("mesma")} titulo="Mesma caixa" recomendada={recomendado === "mesma"}>
            Recolhe, descarta o entulho e devolve a <span className="lowercase">{caixa.codigo}</span>.
          </Opcao>
        </fieldset>

        {modo === "outra" && (
          <Campo rotulo={`Caixa que será entregue * (${disponiveis.length} no pátio)`} div>
            <Combobox
              opcoes={opcoes}
              valor={nova?.id ?? null}
              onChange={setNovaId}
              placeholder="Digite o número ou escolha"
              vazio="Nenhuma caixa disponível com esse número."
              invalido={tentou && !nova}
              rotuloAcessivel="Caixa que será entregue"
            />
          </Campo>
        )}

        <Secao titulo="Datas">
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Coleta *">
              <input className={campo} type="date" value={f.coleta} onChange={set("coleta")} min={atual?.entrega ?? undefined} max={hoje()} />
            </Campo>
            <Campo rotulo="Nova entrega *">
              <input
                className={campo}
                type="date"
                value={f.entrega}
                min={f.coleta || undefined}
                onChange={(e) => setF((x) => ({ ...x, entrega: e.target.value, prazo: prazoEditado || !e.target.value ? x.prazo : somarDias(e.target.value, PRAZO_PADRAO_DIAS) }))}
              />
            </Campo>
            <Campo rotulo="Prazo final" cheio>
              <input
                className={campo}
                type="date"
                value={f.prazo}
                min={f.entrega || undefined}
                onChange={(e) => {
                  setPrazoEditado(true);
                  setF((x) => ({ ...x, prazo: e.target.value }));
                }}
              />
            </Campo>
          </div>
        </Secao>

        <MateriaisSecao linhas={linhas} onChange={setLinhas} />

        <Secao titulo="Pagamento da troca">
          <Campo rotulo="Valor da troca (R$) *">
            <input
              className={`${campo} ${tentou && !valorOk ? "border-red-300" : ""}`}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0,00"
              value={f.valor}
              onChange={set("valor")}
            />
          </Campo>
          {!!valorCaixaAtual && <p className="mt-1 text-xs text-stone-500">Sugestão: o valor da caixa na locação atual.</p>}
          {linhas.length > 0 && valorNum != null && <ResumoValores caixa={valorNum} materiais={totalMateriais} />}
          <div className="mt-3 text-xs font-bold text-mata-800">Pagamento recebido</div>
          <p className="mb-2 text-xs text-stone-500">Deixe em branco se o cliente vai pagar depois.</p>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Data do pagamento">
              <input className={campo} type="date" value={f.pagData} onChange={set("pagData")} max={hoje()} />
            </Campo>
            <Campo rotulo="Valor pago (R$)">
              <input
                className={campo}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0,00"
                value={f.pagValor}
                onChange={(e) => setF((x) => ({ ...x, pagValor: e.target.value, pagData: x.pagData || (e.target.value ? hoje() : "") }))}
              />
            </Campo>
            <Campo rotulo="Forma de pagamento" cheio>
              <select className={campo} value={f.pagForma} onChange={set("pagForma")}>
                <option value="">Selecione…</option>
                {FORMAS_PAGAMENTO.map((fp) => (
                  <option key={fp}>{fp}</option>
                ))}
              </select>
            </Campo>
          </div>
        </Secao>

        <Campo rotulo="Observações">
          <textarea className={`${campo} min-h-16`} value={f.obs} onChange={set("obs")} />
        </Campo>

        {erro && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {erro}
          </p>
        )}

        <div className="flex gap-2">
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
            Voltar
          </button>
          <button className={`${btn.primario} flex-1 sm:flex-none`} disabled={salvando}>
            {salvando ? "Salvando…" : "Conferir troca"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Opcao({
  marcado,
  onEscolher,
  titulo,
  recomendada,
  desabilitada,
  children,
}: {
  marcado: boolean;
  onEscolher: () => void;
  titulo: string;
  recomendada: boolean;
  desabilitada?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-2xl border p-3 text-sm ${marcado ? "border-mata-500 bg-mata-50" : "border-mata-100 bg-white"} ${desabilitada ? "opacity-60" : "cursor-pointer"}`}
    >
      <input type="radio" name="modo" className="mt-1 size-4 accent-mata-700" checked={marcado} disabled={desabilitada} onChange={onEscolher} aria-label={titulo} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2 font-bold text-mata-900">
          {titulo}
          {recomendada && <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">Recomendada</span>}
        </span>
        <span className="block text-xs text-stone-600">{children}</span>
      </span>
    </label>
  );
}

/** Conferência antes de gravar: o que sai, o que entra e quanto custa. */
function Resumo({
  caixa,
  nova,
  coleta,
  entrega,
  prazo,
  valor,
  linhas,
  total,
  pago,
}: {
  caixa: Caixa;
  nova: Caixa;
  coleta: string;
  entrega: string;
  prazo: string;
  valor: number;
  linhas: LinhaMaterial[];
  total: number;
  pago: number;
}) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-base font-bold">Confira a troca</p>
      <div>
        <div className="font-bold">{caixa.cliente || "Cliente não informado"}</div>
        <div className="text-stone-600">{caixa.endereco || "Endereço não informado"}</div>
      </div>
      <div className="rounded-xl bg-amber-50 p-3 text-amber-900">
        <div className="text-xs font-bold uppercase tracking-wide">Será recolhida</div>
        <div className="mt-1 font-bold capitalize">{caixa.codigo}</div>
        <div className="text-xs">Coleta em {formatarData(coleta)}</div>
      </div>
      <div className="rounded-xl bg-mata-50 p-3 text-mata-900">
        <div className="text-xs font-bold uppercase tracking-wide">Será entregue</div>
        <div className="mt-1 font-bold">
          <span className="capitalize">{nova.codigo}</span>
          {nova.id === caixa.id && " (a mesma, vazia)"}
        </div>
        <div className="text-xs">
          Entrega em {formatarData(entrega)} · {prazo ? `prazo ${formatarData(prazo)}` : "sem prazo"}
        </div>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span>Valor da troca</span>
        <strong className={`${linhas.length ? "" : "text-lg"} tabular-nums`}>{dinheiro(valor)}</strong>
      </div>
      {linhas.length > 0 && (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0">{listaMateriais(linhas.map((l) => ({ nome: l.nome, quantidade: Number(l.quantidade), total: 0 })))}</span>
            <strong className="shrink-0 tabular-nums">{dinheiro(totalLinhas(linhas))}</strong>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-stone-200 pt-2">
            <span>Total</span>
            <strong className="text-lg tabular-nums">{dinheiro(total)}</strong>
          </div>
        </>
      )}
      {pago > 0 && (
        <p className="text-xs text-stone-600">
          Pago agora {dinheiro(pago)} · falta {dinheiro(Math.max(0, total - pago))}
        </p>
      )}
    </div>
  );
}
