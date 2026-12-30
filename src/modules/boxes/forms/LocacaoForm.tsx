"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import type { Caixa, FormaPagamento } from "@/lib/types";
import { FORMAS_PAGAMENTO } from "@/lib/types";
import { dinheiro, financeiroLocacao, formatarData, hoje, somarDias, valorDaCaixa } from "@/lib/utils";
import { Modal, Tag, btn, campo, useUI } from "@/components/ui";
import { ClienteSelect } from "@/components/forms/ClienteSelect";
import { CancelarLocacao } from "./CancelarLocacao";
import { MateriaisSecao, ResumoValores, paraLinhas, totalLinhas, validarLinhas } from "./MateriaisSecao";
import { MapaSeletor, type Ponto } from "@/components/map/MapaSeletor";

export const PRAZO_PADRAO_DIAS = 7;

/**
 * Formulário de locação:
 *  - nova locação (caixa disponível);
 *  - recolher a atual e lançar nova (caixa na rua);
 *  - editar a locação atual.
 */
export function LocacaoForm({ caixa, editar, onFechar }: { caixa: Caixa; editar?: boolean; onFechar: () => void }) {
  const { clientes, clientesPorId, recebimentos, novaLocacao, editarLocacao, excluirRecebimento, perfil } = useStore();
  const { aviso, confirmar } = useUI();
  const atual = caixa.locacao;
  const emEdicao = !!editar && !!atual;
  const recolherAntes = !emEdicao && !!atual;

  const [f, setF] = useState(() => ({
    situacao: (emEdicao && caixa.situacao === "RECOLHER" ? "RECOLHER" : "LOCADO") as "LOCADO" | "RECOLHER",
    entrega: emEdicao ? (atual.entrega ?? "") : hoje(),
    prazo: emEdicao ? (atual.prazo ?? "") : somarDias(hoje(), PRAZO_PADRAO_DIAS),
    cliente_id: emEdicao ? atual.cliente_id : null,
    endereco: emEdicao ? (atual.endereco ?? "") : "",
    valor: emEdicao ? String(valorDaCaixa(atual) ?? "") : "",
    obs: emEdicao ? (atual.obs ?? "") : "",
    pagData: "",
    pagValor: "",
    pagForma: "" as FormaPagamento | "",
  }));
  const [ponto, setPonto] = useState<Ponto | null>(() => (emEdicao && atual.gps_lat != null && atual.gps_lng != null ? { lat: atual.gps_lat, lng: atual.gps_lng } : null));
  const [pontoAlterado, setPontoAlterado] = useState(false);
  const [originais] = useState(() => (emEdicao ? paraLinhas(caixa.materiais) : []));
  const [linhas, setLinhas] = useState(originais);
  const [erro, setErro] = useState("");
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const pagos = useMemo(() => (emEdicao ? recebimentos.filter((r) => r.locacao_id === atual.id) : []), [emEdicao, recebimentos, atual]);
  const jaPago = pagos.reduce((a, r) => a + r.valor, 0);
  const valorNum = f.valor === "" ? null : Number(f.valor);
  const pagNum = f.pagValor === "" ? 0 : Number(f.pagValor);
  const totalMateriais = totalLinhas(linhas);
  const totalNum = valorNum == null ? null : Math.round((valorNum + totalMateriais) * 100) / 100;
  const saldoPrevisto = totalNum == null ? null : Math.max(0, totalNum - jaPago - pagNum);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setTentou(true);
    try {
      if (!f.cliente_id) throw new Error("Escolha o cliente. Se ele ainda não existe, cadastre em Configurações → Clientes.");
      if (!f.entrega) throw new Error("Informe a data de entrega.");
      if (f.prazo && f.prazo < f.entrega) throw new Error("O prazo final não pode ser anterior à entrega.");
      if (valorNum != null && (!Number.isFinite(valorNum) || valorNum < 0)) throw new Error("Valor da caixa inválido.");
      const materiais = validarLinhas(linhas, valorNum);

      const temPagamento = f.pagValor !== "" || f.pagData !== "" || f.pagForma !== "";
      if (temPagamento) {
        if (!Number.isFinite(pagNum) || pagNum <= 0) throw new Error("Informe o valor pago.");
        if (!f.pagData) throw new Error("Informe a data do pagamento.");
        if (!f.pagForma) throw new Error("Escolha a forma de pagamento.");
        if (totalNum != null && jaPago + pagNum > totalNum + 0.005) throw new Error(`O valor pago passa do ${linhas.length ? "total" : "valor da caixa"} (${dinheiro(totalNum)}).`);
      }
      if ((linhas.length || originais.length) && (totalNum ?? 0) + 0.005 < jaPago)
        throw new Error(`O total (${dinheiro(totalNum ?? 0)}) ficaria menor que o já pago (${dinheiro(jaPago)}).`);
      const mudouMateriais = JSON.stringify(linhas) !== JSON.stringify(originais);
      const pagamento = temPagamento
        ? {
            data: f.pagData,
            valor: pagNum,
            forma: f.pagForma as FormaPagamento,
          }
        : null;

      const gps = ponto
        ? {
            gps_lat: ponto.lat,
            gps_lng: ponto.lng,
            gps_precisao: null,
            gps_em: pontoAlterado || !emEdicao ? new Date().toISOString() : (atual?.gps_em ?? new Date().toISOString()),
          }
        : { gps_lat: null, gps_lng: null, gps_precisao: null, gps_em: null };
      const comuns = {
        cliente_id: f.cliente_id,
        endereco: f.endereco.trim() || null,
        entrega: f.entrega,
        prazo: f.prazo || null,
        valor_caixa: valorNum,
        // Só vai quando mudou, para não desfazer o que outro aparelho incluiu.
        ...(mudouMateriais ? { materiais } : {}),
        obs: f.obs.trim() || null,
        ...gps,
      };

      if (
        recolherAntes &&
        !(await confirmar(<ResumoLancamento caixa={caixa} cliente={clientesPorId.get(f.cliente_id)?.nome ?? "Cliente não informado"} endereco={comuns.endereco} />, {
          confirmar: "Recolher e lançar",
          voltar: "Voltar",
        }))
      )
        return;

      setSalvando(true);
      if (emEdicao) {
        await editarLocacao(atual.id, comuns, {
          situacao: f.situacao,
          pagamento,
        });
      } else {
        await novaLocacao({
          ...comuns,
          entrega: f.entrega,
          caixa_id: caixa.id,
          cliente_id: f.cliente_id,
          situacao: f.situacao,
          recolher_anterior: recolherAntes,
          recolhida_em: recolherAntes ? new Date().toISOString() : undefined,
          pagamento: pagamento && { id: crypto.randomUUID(), ...pagamento },
        });
      }
      aviso(
        (emEdicao ? "Locação atualizada. " : recolherAntes ? `${caixa.codigo} recolhida e nova locação lançada. ` : "Locação lançada. ") +
          (navigator.onLine ? "" : "Salvo no celular; será enviado ao voltar a internet."),
      );
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function removerPagamento(id: string, valor: number) {
    if (
      !(await confirmar(`Remover o pagamento de ${dinheiro(valor)}?`, {
        confirmar: "Remover",
        perigo: true,
      }))
    )
      return;
    await excluirRecebimento(id);
    aviso("Pagamento removido.");
  }

  const titulo = emEdicao ? `Editar locação · ${caixa.codigo}` : recolherAntes ? `Recolher e nova locação · ${caixa.codigo}` : `Nova locação · ${caixa.codigo}`;
  const finAtual = emEdicao ? financeiroLocacao(atual, recebimentos) : null;

  return (
    <>
      <Modal aberto titulo={titulo} onFechar={cancelando ? () => setCancelando(false) : onFechar}>
        <form onSubmit={salvar} className="space-y-4" noValidate>
          {recolherAntes && atual && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="font-bold">A locação atual será recolhida agora</div>
              <div className="mt-0.5">
                {caixa.cliente} · {caixa.endereco || "sem endereço"}
              </div>
              <div className="mt-1 text-xs">Se ainda houver valor a receber dela, ela continua no Financeiro como inadimplente.</div>
            </div>
          )}

          <Secao titulo="Identificação da caixa">
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Caixa">
                <div className={`${campo} bg-stone-50 font-bold capitalize`}>{caixa.codigo}</div>
              </Campo>
              <Campo rotulo="Situação">
                <select className={campo} value={f.situacao} onChange={set("situacao")}>
                  <option value="LOCADO">LOCADO</option>
                  <option value="RECOLHER">RECOLHER</option>
                </select>
              </Campo>
            </div>
          </Secao>

          <Secao titulo="Datas">
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Data de entrega *">
                <input className={`${campo} ${tentou && !f.entrega ? "border-red-300" : ""}`} type="date" value={f.entrega} onChange={set("entrega")} />
              </Campo>
              <Campo rotulo="Prazo final">
                <input className={campo} type="date" value={f.prazo} onChange={set("prazo")} min={f.entrega || undefined} />
              </Campo>
            </div>
            {f.entrega && (
              <button
                type="button"
                className="mt-1.5 text-xs font-semibold text-mata-700"
                onClick={() =>
                  setF((x) => ({
                    ...x,
                    prazo: somarDias(x.entrega, PRAZO_PADRAO_DIAS),
                  }))
                }
              >
                Prazo = entrega + {PRAZO_PADRAO_DIAS} dias
              </button>
            )}
          </Secao>

          <Secao titulo="Cliente">
            <div className="space-y-3">
              <Campo rotulo="Cliente *" div>
                <ClienteSelect clientes={clientes} valor={f.cliente_id} onChange={(id) => setF((x) => ({ ...x, cliente_id: id }))} invalido={tentou && !f.cliente_id} />
              </Campo>
              <Campo rotulo="Endereço de entrega">
                <input className={campo} value={f.endereco} onChange={set("endereco")} autoCapitalize="characters" placeholder="Rua, número, bairro" />
              </Campo>
            </div>
          </Secao>

          <Secao titulo="Local da entrega no mapa">
            <MapaSeletor
              ponto={ponto}
              endereco={f.endereco}
              onChange={(p) => {
                setPonto(p);
                setPontoAlterado(true);
              }}
            />
          </Secao>

          <MateriaisSecao linhas={linhas} onChange={setLinhas} />

          <Secao titulo="Pagamento">
            <Campo rotulo="Valor da caixa (R$)">
              <input className={campo} type="number" inputMode="decimal" min="0" step="0.01" placeholder="0,00" value={f.valor} onChange={set("valor")} />
            </Campo>
            {linhas.length > 0 && valorNum != null && <ResumoValores caixa={valorNum} materiais={totalMateriais} />}

            {emEdicao && pagos.length > 0 && (
              <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-mata-100">
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-stone-500">
                  <span>Pagamentos registrados</span>
                  {finAtual && <Tag valor={finAtual.situacao} />}
                </div>
                <ul className="divide-y divide-stone-100 text-sm">
                  {pagos.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span>
                        {formatarData(r.data)} · {r.forma}
                      </span>
                      <span className="flex items-center gap-2 font-semibold tabular-nums">
                        {dinheiro(r.valor)}
                        {perfil?.papel === "admin" && (
                          <button type="button" className="text-xs font-semibold text-red-700" onClick={() => removerPagamento(r.id, r.valor)} aria-label="Remover pagamento">
                            ✕
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-3 text-xs font-bold text-mata-800">{emEdicao && pagos.length ? "Registrar novo pagamento" : "Pagamento recebido"}</div>
            <p className="mb-2 text-xs text-stone-500">Deixe em branco se o cliente vai pagar depois. A locação fica pendente no Financeiro.</p>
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
                  onChange={(e) =>
                    setF((x) => ({
                      ...x,
                      pagValor: e.target.value,
                      pagData: x.pagData || (e.target.value ? hoje() : ""),
                    }))
                  }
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
            {saldoPrevisto != null && (
              <div className="mt-3 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-mata-100">
                Saldo a receber: <strong className={`tabular-nums ${saldoPrevisto ? "text-red-700" : "text-emerald-700"}`}>{dinheiro(saldoPrevisto)}</strong>
              </div>
            )}
          </Secao>

          <Campo rotulo="Observações">
            <textarea className={`${campo} min-h-16`} value={f.obs} onChange={set("obs")} />
          </Campo>

          {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

          <div className="flex flex-wrap gap-2">
            {emEdicao && (
              <button type="button" className={`${btn.perigo} w-full sm:w-auto`} onClick={() => setCancelando(true)}>
                Cancelar lançamento
              </button>
            )}
            <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
              {emEdicao ? "Voltar" : "Cancelar"}
            </button>
            <button className={`${btn.primario} flex-1 sm:flex-none`} disabled={salvando}>
              {salvando ? "Salvando…" : emEdicao ? "Salvar alterações" : "Lançar locação"}
            </button>
          </div>
        </form>
      </Modal>
      {cancelando && <CancelarLocacao caixa={caixa} onVoltar={() => setCancelando(false)} onConcluido={onFechar} />}
    </>
  );
}

/** Conferência antes de "Recolher e lançar": quem sai e quem entra. */
function ResumoLancamento({ caixa, cliente, endereco }: { caixa: Caixa; cliente: string; endereco: string | null }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-base font-bold">
        Confira antes de lançar a <span className="capitalize">{caixa.codigo}</span>
      </p>
      <div className="rounded-xl bg-amber-50 p-3 text-amber-900">
        <div className="text-xs font-bold uppercase tracking-wide">Será recolhida</div>
        <div className="mt-1 font-bold">{caixa.cliente || "Cliente não informado"}</div>
        <div>{caixa.endereco || "Endereço não informado"}</div>
        <div className="text-xs">Entregue em {formatarData(caixa.entrega)}</div>
      </div>
      <div className="rounded-xl bg-mata-50 p-3 text-mata-900">
        <div className="text-xs font-bold uppercase tracking-wide">Vai para o novo cliente</div>
        <div className="mt-1 font-bold">{cliente}</div>
        <div>{endereco || "Endereço não informado"}</div>
      </div>
      <p className="text-xs text-stone-600">Se era só para recolher, volte e use “Só recolher”.</p>
    </div>
  );
}

export function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-2xl border border-mata-100 bg-mata-50/50 p-3.5">
      <legend className="px-1.5 text-xs font-bold uppercase tracking-wide text-mata-700">{titulo}</legend>
      {children}
    </fieldset>
  );
}

export function Campo({ rotulo, cheio, div, children }: { rotulo: string; cheio?: boolean; div?: boolean; children: ReactNode }) {
  // "div" para campos com lista própria (um <label> reabriria a lista ao tocar numa opção).
  const El = div ? "div" : "label";
  return (
    <El className={`flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900 ${cheio ? "col-span-2" : ""}`}>
      {rotulo}
      {children}
    </El>
  );
}
