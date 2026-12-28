"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Pagamento } from "@/lib/types";
import { dinheiro, formatarData, isNum, normalizar, saldo, situacaoFinanceira } from "@/lib/utils";
import { Modal, Tag, Vazio, btn, campo, useUI } from "@/components/ui";
import { CampoBusca, type Opcao } from "@/components/forms/Combobox";

/** Registros que vieram da planilha antes da integração (só consulta e ajuste). */
export function PlanilhaAntiga() {
  const { pagamentos } = useStore();
  const [form, setForm] = useState<Pagamento | null>(null);
  const [busca, setBusca] = useState("");
  const lista = pagamentos.filter((p) => normalizar(p.cliente + " " + (p.obs || "")).includes(normalizar(busca)));
  const sugestoes = useMemo<Opcao[]>(
    () =>
      [...new Set(pagamentos.map((p) => p.cliente))].map((nome) => ({
        valor: nome,
        rotulo: nome,
      })),
    [pagamentos],
  );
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
  const [f, setF] = useState({
    devido: s(pagamento.devido),
    pago: s(pagamento.pago),
    data_pagamento: pagamento.data_pagamento ?? "",
    obs: pagamento.obs ?? "",
  });
  const [erro, setErro] = useState("");
  const num = (v: string) => (v === "" ? null : Number(v));
  const previsto = saldo({
    ...pagamento,
    devido: num(f.devido),
    pago: num(f.pago),
  });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    try {
      for (const k of ["devido", "pago"] as const) if (f[k] !== "" && (isNaN(Number(f[k])) || Number(f[k]) < 0)) throw new Error("Valores devem ser números positivos.");
      await salvarPagamento(pagamento.id, {
        ...pagamento,
        devido: num(f.devido),
        pago: num(f.pago),
        data_pagamento: f.data_pagamento || null,
        obs: f.obs.trim() || null,
      });
      aviso("Registro salvo.");
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  async function excluir() {
    if (
      !(await confirmar(`Excluir o registro antigo de ${pagamento.cliente}?`, {
        confirmar: "Excluir",
        perigo: true,
      }))
    )
      return;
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
