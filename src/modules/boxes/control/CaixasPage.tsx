"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { SITUACOES } from "@/lib/types";
import { alerta, normalizar } from "@/lib/utils";
import { Cabecalho, Vazio, btn } from "@/components/ui";
import { JanelaCaixa, type AberturaCaixa } from "@/modules/boxes/forms/CaixaForm";
import { CampoBusca, useSugestoesBusca } from "@/components/forms/Combobox";
import { CartaoCaixa } from "@/modules/boxes/components/CartaoCaixa";
import { useRecolhimento } from "@/modules/boxes/components/useRecolhimento";

const FILTROS_CAIXAS = ["TODOS", ...SITUACOES, "VENCIDO", "VENCE HOJE", "SEM PRAZO", "NO PRAZO"];

const FILTROS_RECOLHER = ["TODOS", "RECOLHER", "VENCIDO", "VENCE HOJE", "SEM PRAZO"];

export function CaixasPage({ modo, filtroInicial }: { modo: "caixas" | "recolher"; filtroInicial: string }) {
  const { caixas } = useStore();
  const sugestoes = useSugestoesBusca();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState(filtroInicial);
  const [janela, setJanela] = useState<AberturaCaixa | null>(null);

  const lista = useMemo(() => {
    const termo = normalizar(busca);
    const l = caixas.filter((c) => {
      const a = alerta(c);
      if (modo === "recolher" && !["RECOLHER", "VENCIDO", "VENCE HOJE", "SEM PRAZO"].includes(a)) return false;
      if (filtro !== "TODOS" && c.situacao !== filtro && a !== filtro) return false;
      return normalizar([c.codigo, c.cliente, c.endereco, c.obs].join(" ")).includes(termo);
    });
    if (modo === "recolher") l.sort((a, b) => (a.prazo || "9999").localeCompare(b.prazo || "9999"));
    return l;
  }, [caixas, busca, filtro, modo]);

  const confirmarRecolhimento = useRecolhimento();

  return (
    <>
      <Cabecalho
        titulo={modo === "recolher" ? "Recolhimentos" : "Controle de caixas"}
        descricao={modo === "recolher" ? "Retiradas solicitadas e locações que precisam de atenção, por prazo." : "Cadastre, localize e atualize suas caixas de entulho."}
      >
        {modo === "caixas" && (
          <button className={`${btn.primario} hidden sm:inline-flex`} onClick={() => setJanela({ tipo: "nova" })}>
            + Nova caixa
          </button>
        )}
      </Cabecalho>

      <div className="sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-20 -mx-4 mb-3 space-y-2 bg-[#f3f6f3]/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0">
        <CampoBusca valor={busca} onChange={setBusca} sugestoes={sugestoes} placeholder="Buscar caixa, cliente ou endereço" />
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {(modo === "recolher" ? FILTROS_RECOLHER : FILTROS_CAIXAS).map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${filtro === f ? "bg-mata-700 text-white" : "bg-white text-stone-600 ring-1 ring-mata-100"}`}
            >
              {f === "TODOS" ? "Todos" : f}
            </button>
          ))}
        </div>
      </div>

      <p className="mb-2 text-xs text-stone-500">{lista.length} registro(s)</p>

      {lista.length === 0 ? (
        <Vazio>Nenhuma caixa encontrada.</Vazio>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => (
            <CartaoCaixa
              key={c.id}
              caixa={c}
              onEditar={() => setJanela({ tipo: "editar", caixa: c })}
              onNovaLocacao={() => setJanela({ tipo: "locacao", caixa: c })}
              onRecolher={() => confirmarRecolhimento(c)}
              onTrocar={() => setJanela({ tipo: "trocar", caixa: c })}
              onCancelar={() => setJanela({ tipo: "cancelar", caixa: c })}
            />
          ))}
        </div>
      )}

      {modo === "caixas" && (
        <button
          onClick={() => setJanela({ tipo: "nova" })}
          aria-label="Nova caixa"
          className="nao-imprimir fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 grid size-14 place-items-center rounded-2xl bg-mata-700 text-3xl text-white shadow-xl active:scale-95 sm:hidden"
        >
          +
        </button>
      )}

      {janela && <JanelaCaixa abertura={janela} onFechar={() => setJanela(null)} />}
    </>
  );
}
