"use client";

import { detalheCobranca, dinheiro, ehTroca, formatarData, linkWhatsApp, valorDaCaixa } from "@/lib/utils";
import { Tag, Vazio, btn } from "@/components/ui";
import type { Linha } from "./tipos";

export function ListaCobrancas({ linhas, inadimplente, onPagar }: { linhas: Linha[]; inadimplente: boolean; onPagar: (l: Linha) => void }) {
  if (!linhas.length) return <Vazio>{inadimplente ? "Nenhuma caixa recolhida com pagamento em aberto." : "Nenhuma locação pendente de pagamento."}</Vazio>;
  const ordenadas = [...linhas].sort((a, b) =>
    inadimplente ? (a.l.recolhida_em ?? "").localeCompare(b.l.recolhida_em ?? "") : (a.l.prazo ?? "9999").localeCompare(b.l.prazo ?? "9999"),
  );
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {ordenadas.map((x) => {
        const whats =
          inadimplente && x.telefone && x.f.saldo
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
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Tag valor={inadimplente ? "INADIMPLENTE" : x.f.situacao} />
                {ehTroca(x.l) && <Tag valor="Troca" />}
              </div>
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
            {x.materiais.length > 0 && <p className="mt-2 text-xs text-stone-600">{detalheCobranca(x.l.caixa_codigo, valorDaCaixa(x.l), x.materiais, x.f.valor)}</p>}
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
