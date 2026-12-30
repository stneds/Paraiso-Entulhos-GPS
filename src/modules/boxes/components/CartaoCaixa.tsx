"use client";

import { useStore } from "@/lib/store";
import type { Caixa } from "@/lib/types";
import { alerta, diasAtePrazo, dinheiro, financeiroLocacao, formatarData, linkMapa, listaMateriais, naRua, podeTrocar } from "@/lib/utils";
import { MenuAcoes, Tag, btn } from "@/components/ui";

export function CartaoCaixa({
  caixa: c,
  onEditar,
  onNovaLocacao,
  onRecolher,
  onTrocar,
  onCancelar,
}: {
  caixa: Caixa;
  onEditar: () => void;
  onNovaLocacao: () => void;
  onRecolher: () => void;
  onTrocar: () => void;
  onCancelar: () => void;
}) {
  const { recebimentos } = useStore();
  const a = alerta(c);
  const d = diasAtePrazo(c);
  const rua = naRua(c);
  const fin = c.locacao ? financeiroLocacao(c.locacao, recebimentos) : null;
  const temGps = c.gps_lat != null && c.gps_lng != null;
  const mapa = temGps ? linkMapa(c.gps_lat!, c.gps_lng!) : c.endereco ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.endereco) : null;

  return (
    <article className={`flex flex-col rounded-2xl border bg-white p-4 shadow-sm ${a === "VENCIDO" || a === "RECOLHER" ? "border-red-100" : "border-mata-100"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold capitalize text-mata-900">{c.codigo}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Tag valor={c.situacao} />
            {a !== c.situacao && <Tag valor={a} />}
          </div>
        </div>
        <div className="flex items-start gap-1">
          {rua && d !== null && (
            <div className={`text-right text-xs font-semibold ${d < 0 ? "text-red-700" : d === 0 ? "text-amber-700" : "text-stone-500"}`}>
              {d < 0 ? `${Math.abs(d)} d de atraso` : d === 0 ? "vence hoje" : `faltam ${d} d`}
            </div>
          )}
          {c.locacao && <MenuAcoes rotulo={`Mais opções da ${c.codigo}`} acoes={[{ rotulo: "Cancelar lançamento", perigo: true, onClick: onCancelar }]} />}
        </div>
      </div>

      {rua ? (
        <>
          <div className="mt-3 space-y-0.5 text-sm">
            <div className="font-semibold text-mata-950">{c.cliente || <span className="text-stone-400">Cliente não informado</span>}</div>
            <div className="text-stone-600">{c.endereco || <span className="text-stone-400">Sem endereço</span>}</div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-2.5 text-xs">
            <div>
              <div className="text-stone-500">Entrega</div>
              <div className="font-semibold">{formatarData(c.entrega)}</div>
            </div>
            <div>
              <div className="text-stone-500">Prazo final</div>
              <div className="font-semibold">{formatarData(c.prazo)}</div>
            </div>
          </div>

          {fin && (
            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-stone-600">
                {fin.valor == null ? "Valor não informado" : fin.saldo ? `Falta receber ${dinheiro(fin.saldo)}` : `Valor ${dinheiro(fin.valor)}`}
              </span>
              <Tag valor={fin.situacao} />
            </div>
          )}
          {c.materiais.length > 0 && <p className="mt-1.5 truncate text-xs text-stone-600">Materiais: {listaMateriais(c.materiais)}</p>}
          {temGps && <p className="mt-1.5 text-xs text-stone-500">📍 Local de entrega marcado no mapa</p>}
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {c.situacao === "PENDÊNCIA" ? `Pendência: ${c.obs || "verifique a caixa."}` : "No pátio, pronta para locar."}
        </p>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        <button className={`${btn.secundario} flex-1 basis-[45%] py-2`} onClick={onEditar}>
          Editar
        </button>
        {mapa && rua && (
          <a className={`${btn.secundario} flex-1 basis-[45%] py-2`} href={mapa} target="_blank" rel="noopener noreferrer">
            {temGps ? "📍 Mapa" : "Endereço"}
          </a>
        )}
        {podeTrocar(c) && (
          <button className={`${btn.primario} flex-1 basis-[45%] py-2`} onClick={onTrocar}>
            Trocar
          </button>
        )}
        {rua ? (
          <button className={`${btn.primario} flex-1 basis-[45%] py-2`} onClick={onRecolher}>
            Recolher
          </button>
        ) : (
          c.situacao !== "PENDÊNCIA" && (
            <button className={`${btn.primario} flex-1 basis-[45%] py-2`} onClick={onNovaLocacao}>
              Nova locação
            </button>
          )
        )}
      </div>
    </article>
  );
}
