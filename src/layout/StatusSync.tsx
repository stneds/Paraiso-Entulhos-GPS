"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "@/lib/store";
import type { Operacao } from "@/lib/types";
import { formatarDataHora } from "@/lib/utils";
import { Modal, btn, useUI } from "@/components/ui";

const ROTULO_RPC = {
  nova_locacao: "Nova locação",
  editar_locacao: "Edição de locação",
  recolher_caixa: "Recolhimento",
  trocar_caixa: "Troca de caixa",
  cancelar_locacao: "Cancelamento de lançamento",
};
const ROTULO_TABELA: Record<string, string> = {
  caixas: "Caixa",
  locacoes: "Locação",
  clientes: "Cliente",
  recebimentos: "Pagamento",
  materiais: "Material",
  pagamentos: "Financeiro antigo",
};
const ROTULO_TIPO = { insert: "inclusão", update: "alteração", delete: "exclusão" };

const descrever = (o: Operacao) => (o.tipo === "rpc" ? ROTULO_RPC[o.rpc] : `${ROTULO_TABELA[o.tabela] ?? o.tabela} (${ROTULO_TIPO[o.tipo]})`);

// ---------------------------------------------------------------------
/** Indicador do topo: sem pendências, o toque sincroniza; com pendências, abre as opções de enviar e descartar. */
export function StatusSync() {
  const { online, pendentes, sincronizando, erroSync, sincronizar, modoOffline } = useStore();
  const [aberto, setAberto] = useState(false);
  const cor = !online || modoOffline ? "bg-amber-400" : pendentes.length ? "bg-amber-400" : "bg-emerald-400";
  const texto = sincronizando
    ? "Sincronizando…"
    : !online || modoOffline
      ? `Offline${pendentes.length ? ` · ${pendentes.length} pendente(s)` : ""}`
      : pendentes.length
        ? `${pendentes.length} pendente(s)`
        : "Online";
  return (
    <>
      <button
        onClick={() => (pendentes.length ? setAberto(true) : sincronizar())}
        title={erroSync || (pendentes.length ? "Toque para ver as pendências" : "Toque para sincronizar")}
        className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white"
      >
        <span className={`size-2 rounded-full ${cor} ${sincronizando ? "animate-pulse" : ""}`} />
        {texto}
      </button>
      {/* No body: dentro do topo, a janela ficaria atrás da barra inferior. */}
      {aberto && createPortal(<Pendencias onFechar={() => setAberto(false)} />, document.body)}
    </>
  );
}

function Pendencias({ onFechar }: { onFechar: () => void }) {
  const { pendentes, sincronizando, erroSync, sincronizar, descartarPendentes } = useStore();
  const { aviso, confirmar } = useUI();

  async function descartar() {
    const ok = await confirmar(`Descartar ${pendentes.length} alteração(ões) ainda não enviada(s)? Elas serão perdidas e não dá para desfazer.`, {
      confirmar: "Descartar",
      voltar: "Voltar",
      perigo: true,
    });
    if (!ok) return;
    onFechar();
    await descartarPendentes();
    aviso("Pendências descartadas.");
  }

  return (
    <Modal aberto titulo="Alterações não enviadas" onFechar={onFechar}>
      {pendentes.length === 0 ? (
        <p className="text-sm text-stone-600">Tudo enviado. Não há alterações pendentes neste aparelho.</p>
      ) : (
        <>
          <p className="text-sm text-stone-600">Feitas neste aparelho e ainda não enviadas. Elas sobem sozinhas quando a internet voltar.</p>
          <ul className="mt-3 divide-y divide-stone-100 rounded-xl px-3 text-sm ring-1 ring-mata-100">
            {pendentes.map((o) => (
              <li key={o.uid} className="flex items-baseline justify-between gap-3 py-2">
                <span className="font-semibold text-mata-950">{descrever(o)}</span>
                <span className="shrink-0 text-xs text-stone-500">{formatarDataHora(o.em)}</span>
              </li>
            ))}
          </ul>
          {erroSync && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{erroSync}</p>}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button className={btn.primario} disabled={sincronizando} onClick={() => sincronizar()}>
              {sincronizando ? "Enviando…" : "Enviar agora"}
            </button>
            <button className={btn.perigo} disabled={sincronizando} onClick={descartar}>
              Descartar pendências
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
