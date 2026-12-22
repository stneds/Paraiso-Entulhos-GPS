"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Pagamento } from "@/lib/types";
import { csvPagamentos, dinheiro, formatarData, isNum, normalizar, saldo, situacaoFinanceira, soma } from "@/lib/utils";
import { Cabecalho, Kpi, Modal, Tag, Vazio, btn, campo, useUI } from "./ui";

const FILTROS = ["TODOS", "A INFORMAR", "PENDENTE", "PARCIAL", "PAGO", "SEM COBRANÇA"];

export function FinanceiroPage({ filtroInicial }: { filtroInicial: string }) {
  const { pagamentos } = useStore();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState(filtroInicial);
  const [form, setForm] = useState<{ pagamento?: Pagamento } | null>(null);

  const t = useMemo(
    () => ({
      aReceber: soma(pagamentos, (p) => p.devido),
      recebido: soma(pagamentos, (p) => p.pago),
      saldo: soma(pagamentos, saldo),
      semValor: pagamentos.filter((p) => !isNum(p.devido)).length,
    }),
    [pagamentos],
  );

  const lista = useMemo(() => {
    const termo = normalizar(busca);
    return pagamentos.filter((p) => (filtro === "TODOS" || situacaoFinanceira(p) === filtro) && normalizar(p.cliente + " " + (p.obs || "")).includes(termo));
  }, [pagamentos, busca, filtro]);

  return (
    <>
      <Cabecalho titulo="Financeiro" descricao="Valores contratados, recebidos e pendentes por cliente.">
        <button className={`${btn.secundario} hidden sm:inline-flex`} onClick={() => csvPagamentos(lista)}>
          Exportar CSV
        </button>
        <button className={btn.primario} onClick={() => setForm({})}>
          + Novo registro
        </button>
      </Cabecalho>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo="A receber lançado" valor={<span className="text-xl sm:text-2xl">{dinheiro(t.aReceber)}</span>} onClick={() => setFiltro("TODOS")} />
        <Kpi rotulo="Recebido lançado" valor={<span className="text-xl sm:text-2xl">{dinheiro(t.recebido)}</span>} tom="verde" onClick={() => setFiltro("PAGO")} />
        <Kpi rotulo="Saldo pendente" valor={<span className="text-xl sm:text-2xl">{dinheiro(t.saldo)}</span>} tom="vermelho" onClick={() => setFiltro("PENDENTE")} />
        <Kpi rotulo="Sem valor" valor={t.semValor} detalhe="Preencher os dados" tom="amarelo" onClick={() => setFiltro("A INFORMAR")} />
      </div>

      <p className="my-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Os registros financeiros são separados das caixas. Os valores das caixas não são somados aqui para evitar cobrança duplicada.
      </p>

      <div className="mb-3 space-y-2">
        <input className={campo} type="search" placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar cliente" />
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {FILTROS.map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${filtro === f ? "bg-mata-700 text-white" : "bg-white text-stone-600 ring-1 ring-mata-100"}`}
            >
              {f === "TODOS" ? "Todos" : f}
            </button>
          ))}
        </div>
      </div>

      <p className="mb-2 text-xs text-stone-500">{lista.length} registro(s)</p>
      {lista.length === 0 ? (
        <Vazio>Nenhum registro encontrado.</Vazio>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-mata-100 bg-white shadow-sm">
          <ul className="divide-y divide-stone-100">
            {lista.map((p) => (
              <li key={p.id}>
                <button onClick={() => setForm({ pagamento: p })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-mata-50/50">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-mata-950">{p.cliente}</div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      {p.quantidade ?? "—"} locação(ões) · pagamento {formatarData(p.data_pagamento)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Tag valor={situacaoFinanceira(p)} />
                    <div className="mt-1 text-xs tabular-nums text-stone-600">
                      {isNum(p.devido) ? (
                        <>
                          {dinheiro(p.pago ?? 0)} / {dinheiro(p.devido)}
                        </>
                      ) : (
                        "sem valor"
                      )}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {form && <PagamentoForm pagamento={form.pagamento} onFechar={() => setForm(null)} />}
    </>
  );
}

function PagamentoForm({ pagamento, onFechar }: { pagamento?: Pagamento; onFechar: () => void }) {
  const { salvarPagamento, excluirPagamento, perfil } = useStore();
  const { aviso, confirmar } = useUI();
  const s = (v: number | null | undefined) => (v == null ? "" : String(v));
  const [f, setF] = useState({
    cliente: pagamento?.cliente ?? "",
    quantidade: s(pagamento?.quantidade),
    data_pagamento: pagamento?.data_pagamento ?? "",
    devido: s(pagamento?.devido),
    pago: s(pagamento?.pago),
    obs: pagamento?.obs ?? "",
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const num = (v: string) => (v === "" ? null : Number(v));
  const saldoPrevisto = f.devido !== "" ? Math.max(0, Number(f.devido) - Number(f.pago || 0)) : null;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    try {
      if (!f.cliente.trim()) throw new Error("Informe o cliente.");
      for (const k of ["quantidade", "devido", "pago"] as const) if (f[k] !== "" && (isNaN(Number(f[k])) || Number(f[k]) < 0)) throw new Error("Valores devem ser números positivos.");
      setSalvando(true);
      await salvarPagamento(pagamento?.id ?? null, {
        cliente: f.cliente.trim(),
        quantidade: f.quantidade === "" ? null : Math.round(Number(f.quantidade)),
        data_pagamento: f.data_pagamento || null,
        devido: num(f.devido),
        pago: num(f.pago),
        obs: f.obs.trim() || null,
      });
      aviso(navigator.onLine ? "Registro salvo." : "Salvo no celular; será enviado ao voltar a internet.");
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!pagamento || !(await confirmar(`Excluir o registro financeiro de ${pagamento.cliente}?`, { confirmar: "Excluir", perigo: true }))) return;
    await excluirPagamento(pagamento.id);
    aviso("Registro excluído.");
    onFechar();
  }

  const rot = "flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900";
  return (
    <Modal aberto titulo={pagamento ? "Editar registro financeiro" : "Novo registro financeiro"} onFechar={onFechar}>
      <form onSubmit={salvar} className="grid grid-cols-2 gap-3">
        <label className={`${rot} col-span-2`}>
          Cliente
          <input className={campo} value={f.cliente} onChange={set("cliente")} required autoCapitalize="characters" />
        </label>
        <label className={rot}>
          Qtd. de locações
          <input className={campo} type="number" inputMode="numeric" min="0" step="1" value={f.quantidade} onChange={set("quantidade")} />
        </label>
        <label className={rot}>
          Data de pagamento
          <input className={campo} type="date" value={f.data_pagamento} onChange={set("data_pagamento")} />
        </label>
        <label className={rot}>
          Valor a receber (R$)
          <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" value={f.devido} onChange={set("devido")} />
        </label>
        <label className={rot}>
          Valor pago (R$)
          <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" value={f.pago} onChange={set("pago")} />
        </label>
        <div className="col-span-2 rounded-xl bg-stone-50 px-3 py-2 text-sm">
          Saldo pendente: <strong className="tabular-nums">{dinheiro(saldoPrevisto)}</strong>
        </div>
        <label className={`${rot} col-span-2`}>
          Observações
          <textarea className={`${campo} min-h-20`} value={f.obs} onChange={set("obs")} />
        </label>
        {erro && <p className="col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="col-span-2 mt-1 flex flex-wrap gap-2">
          {pagamento && perfil?.papel === "admin" && (
            <button type="button" className={btn.perigo} onClick={excluir}>
              Excluir
            </button>
          )}
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
            Cancelar
          </button>
          <button className={`${btn.primario} flex-1 sm:flex-none`} disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
