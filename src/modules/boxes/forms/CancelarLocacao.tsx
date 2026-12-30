"use client";

import { useEffect, useState, type ReactNode } from "react";
import { buscarLocacao, useStore } from "@/lib/store";
import type { Caixa, DestinoCancelamento, LocacaoComRecebimentos } from "@/lib/types";
import { ehTroca, estaDisponivel, formatarData, nomeCliente } from "@/lib/utils";
import { Modal, btn, campo, useUI } from "@/components/ui";

/** Desfaz uma locação lançada por engano. "Voltar" fecha a janela sem mudar nada. */
export function CancelarLocacao({ caixa, onVoltar, onConcluido }: { caixa: Caixa; onVoltar: () => void; onConcluido: () => void }) {
  const { caixas, locacoes, recebimentos, clientesPorId, cancelarLocacao, perfil } = useStore();
  const { aviso } = useUI();
  const [motivo, setMotivo] = useState("");
  const [escolha, setEscolha] = useState<DestinoCancelamento | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [doServidor, setDoServidor] = useState<LocacaoComRecebimentos | null>(null);
  const [falha, setFalha] = useState("");
  const [tentativa, setTentativa] = useState(0);

  const atual = caixa.locacao;
  const anteriorId = atual?.anterior_id ?? null;
  const temPagamento = !!atual && recebimentos.some((r) => r.locacao_id === atual.id);

  // A anterior só está carregada se tiver valor a receber (ou recolhimento ainda na fila); senão, busca no servidor.
  const local = anteriorId ? locacoes.find((l) => l.id === anteriorId) : undefined;
  const anterior: LocacaoComRecebimentos | null = local ? { ...local, recebimentos: recebimentos.filter((r) => r.locacao_id === local.id) } : doServidor;
  const buscar = !!anteriorId && !local;
  useEffect(() => {
    if (!buscar || !anteriorId) return;
    let vivo = true;
    const consulta = navigator.onLine
      ? buscarLocacao(anteriorId)
      : Promise.reject(new Error("Sem internet: os dados da locação anterior não estão neste aparelho. Conecte-se para poder reabrir."));
    consulta
      .then((l) => {
        if (!vivo) return;
        setDoServidor(l);
        setFalha(l ? "" : "A locação anterior não foi encontrada.");
      })
      .catch((e) => vivo && setFalha((e as Error).message));
    return () => {
      vivo = false;
    };
  }, [buscar, anteriorId, tentativa]);

  // Troca por outra caixa: a locação anterior volta para a caixa original, que precisa estar livre no pátio.
  const troca = ehTroca(atual);
  const outraCaixa = atual?.tipo === "troca_outra";
  const origem = outraCaixa && anterior ? caixas.find((c) => c.id === anterior.caixa_id) : undefined;
  const motivoBloqueio = !anterior
    ? falha
    : outraCaixa && !origem
      ? `A ${anterior.caixa_codigo} não está mais no cadastro.`
      : origem?.locacao_id
        ? `A ${origem.codigo} já está em outra locação. Não dá para desfazer a troca.`
        : origem && !estaDisponivel(origem)
          ? `A ${origem.codigo} não está DISPONÍVEL (está em ${origem.situacao}). Não dá para desfazer a troca.`
          : anterior.status !== "encerrada" || (!outraCaixa && anterior.caixa_id !== caixa.id)
            ? "A locação anterior não pode ser reaberta."
            : "";
  const podeReabrir = !!anterior && !motivoBloqueio;
  // Sem locação anterior só existe um destino possível.
  const destino: DestinoCancelamento | null = anteriorId ? escolha : "disponivel";

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    try {
      if (!atual) throw new Error("Esta caixa não tem locação para cancelar.");
      if (!motivo.trim()) throw new Error("Informe o motivo do cancelamento.");
      if (!destino) throw new Error("Informe onde a caixa está.");
      if (destino === "reabrir" && !podeReabrir) throw new Error(motivoBloqueio || "Aguarde os dados da locação anterior.");
      setSalvando(true);
      await cancelarLocacao({ locacao_id: atual.id, destino, motivo: motivo.trim() }, destino === "reabrir" ? (anterior ?? undefined) : undefined);
      aviso(
        `Lançamento cancelado. ${destino === "reabrir" ? `${origem?.codigo ?? caixa.codigo} voltou para ${nomeCliente(anterior!, clientesPorId)}.` : `${caixa.codigo} está disponível.`}` +
          (navigator.onLine ? "" : " Salvo no celular; será enviado ao voltar a internet."),
      );
      onConcluido();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto titulo={`Cancelar lançamento · ${caixa.codigo}`} onFechar={onVoltar}>
      <form onSubmit={salvar} className="space-y-4" noValidate>
        <div className="rounded-2xl border border-red-100 bg-red-50 p-3 text-sm text-red-900">
          <div className="text-xs font-bold uppercase tracking-wide">{troca ? "Esta troca será cancelada" : "Este lançamento será cancelado"}</div>
          <div className="mt-1 font-bold capitalize">{caixa.codigo}</div>
          <div className="font-semibold">{caixa.cliente || "Cliente não informado"}</div>
          <div>{caixa.endereco || "Endereço não informado"}</div>
          <div className="mt-1 text-xs">Entrega em {formatarData(caixa.entrega)}. Sai dos relatórios e do financeiro e fica registrado no Histórico.</div>
        </div>

        {temPagamento ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Esta locação tem pagamento registrado. Remova o pagamento em “Editar locação” antes de cancelar o lançamento.
            {perfil?.papel !== "admin" && " Só o administrador pode remover pagamentos."}
          </p>
        ) : (
          <>
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-[13px] font-semibold text-mata-900">Onde a caixa está agora? *</legend>
              <Destino marcado={destino === "disponivel"} onEscolher={() => setEscolha("disponivel")} titulo="No pátio">
                {outraCaixa ? "As duas caixas ficam DISPONÍVEIS e a locação anterior continua encerrada." : "A caixa fica DISPONÍVEL."}
              </Destino>
              {anteriorId && (
                <Destino
                  marcado={destino === "reabrir"}
                  onEscolher={() => setEscolha("reabrir")}
                  titulo={troca ? "Desfazer a troca" : "Ainda no cliente anterior"}
                  desabilitado={!podeReabrir}
                >
                  {podeReabrir ? (
                    <>
                      A locação de <strong>{nomeCliente(anterior, clientesPorId)}</strong> ({anterior.endereco || "endereço não informado"}, entrega em{" "}
                      {formatarData(anterior.entrega)}) é reaberta
                      {origem ? ` na ${origem.codigo}, e a ${caixa.codigo} fica DISPONÍVEL.` : "."}
                    </>
                  ) : (
                    motivoBloqueio || "Buscando a locação anterior…"
                  )}
                </Destino>
              )}
              {buscar && falha && (
                <button
                  type="button"
                  className="text-xs font-semibold text-mata-700"
                  onClick={() => {
                    setFalha("");
                    setTentativa((t) => t + 1);
                  }}
                >
                  Tentar de novo
                </button>
              )}
            </fieldset>

            <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
              Motivo *
              <textarea
                className={`${campo} min-h-16`}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={300}
                placeholder="ex.: era só para recolher a caixa"
              />
            </label>
          </>
        )}

        {erro && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {erro}
          </p>
        )}

        <div className="flex gap-2">
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onVoltar}>
            Voltar
          </button>
          {!temPagamento && (
            <button className={`${btn.perigo} flex-1 sm:flex-none`} disabled={salvando}>
              {salvando ? "Cancelando…" : "Cancelar lançamento"}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

function Destino({
  marcado,
  onEscolher,
  titulo,
  desabilitado,
  children,
}: {
  marcado: boolean;
  onEscolher: () => void;
  titulo: string;
  desabilitado?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-2xl border p-3 text-sm ${marcado ? "border-mata-500 bg-mata-50" : "border-mata-100 bg-white"} ${desabilitado ? "opacity-60" : "cursor-pointer"}`}
    >
      <input type="radio" name="destino" className="mt-1 size-4 accent-mata-700" checked={marcado} disabled={desabilitado} onChange={onEscolher} />
      <span className="min-w-0">
        <span className="block font-bold text-mata-900">{titulo}</span>
        <span className="block text-xs text-stone-600">{children}</span>
      </span>
    </label>
  );
}
