"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { FormaPagamento } from "@/lib/types";
import { FORMAS_PAGAMENTO } from "@/lib/types";
import { detalheCobranca, dinheiro, ehTroca, formatarData, hoje, valorDaCaixa } from "@/lib/utils";
import { Modal, Tag, btn, campo, useUI } from "@/components/ui";
import type { Linha } from "./tipos";

export function InformarPagamento({ linha, onFechar }: { linha: Linha; onFechar: () => void }) {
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
          <div className="flex items-start justify-between gap-2 font-bold text-mata-950">
            {linha.cliente}
            {ehTroca(linha.l) && <Tag valor="Troca" />}
          </div>
          <div className="capitalize text-stone-600">
            {linha.l.caixa_codigo} · entregue em {formatarData(linha.l.entrega)}
            {linha.l.recolhida_em && ` · coletada em ${formatarData(linha.l.recolhida_em)}`}
          </div>
          {linha.materiais.length > 0 && (
            <div className="mt-1 text-xs text-stone-600">{detalheCobranca(linha.l.caixa_codigo, valorDaCaixa(linha.l), linha.materiais, linha.f.valor)}</div>
          )}
          {!semValor && (
            <div className="mt-1">
              Valor {dinheiro(linha.f.valor)} · já pago {dinheiro(linha.f.pago)} · <strong className="text-red-700">falta {dinheiro(linha.f.saldo)}</strong>
            </div>
          )}
        </div>
        {semValor && (
          <label className={`${rot} col-span-2`}>
            Valor da caixa (R$) *
            <input
              className={campo}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={f.valorCaixa}
              onChange={(e) =>
                setF({
                  ...f,
                  valorCaixa: e.target.value,
                  valor: f.valor || e.target.value,
                })
              }
              autoFocus
            />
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
