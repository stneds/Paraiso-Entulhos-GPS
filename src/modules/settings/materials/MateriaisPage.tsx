"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Material } from "@/lib/types";
import { dinheiro, normalizar } from "@/lib/utils";
import { Cabecalho, Tag, Vazio, btn, useUI } from "@/components/ui";
import { CampoBusca } from "@/components/forms/Combobox";
import { MaterialForm } from "./MaterialForm";

/** Cadastro de materiais: é daqui que a locação e a troca escolhem o material e o preço. */
export function MateriaisPage() {
  const { materiais, perfil, ativarMaterial } = useStore();
  const { aviso, confirmar } = useUI();
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<{ material?: Material } | null>(null);
  const admin = perfil?.papel === "admin";

  const sugestoes = useMemo(() => materiais.map((m) => ({ valor: m.id, rotulo: m.nome })), [materiais]);
  const lista = useMemo(() => {
    const t = normalizar(busca.trim());
    return materiais.filter((m) => normalizar(m.nome).includes(t)).sort((a, b) => Number(b.ativo) - Number(a.ativo));
  }, [materiais, busca]);

  async function alternar(m: Material) {
    if (m.ativo && !(await confirmar(`Desativar ${m.nome}? Ele some dos novos lançamentos; as locações que já o usam não mudam.`, { confirmar: "Desativar", perigo: true })))
      return;
    try {
      await ativarMaterial(m.id, !m.ativo);
      aviso(m.ativo ? "Material desativado." : "Material reativado.");
    } catch (e) {
      aviso((e as Error).message);
    }
  }

  return (
    <>
      <Cabecalho titulo="Materiais" descricao={`${materiais.length} material(is) cadastrado(s). A locação e a troca usam o preço desta lista.`}>
        <button className={btn.primario} onClick={() => setForm({})}>
          + Novo material
        </button>
      </Cabecalho>

      <CampoBusca className="mb-3" valor={busca} onChange={setBusca} sugestoes={sugestoes} placeholder="Buscar material" rotuloAcessivel="Buscar material" />

      {lista.length === 0 ? (
        <Vazio>{materiais.length ? "Nenhum material encontrado." : "Nenhum material cadastrado ainda."}</Vazio>
      ) : (
        <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-mata-100 bg-white shadow-sm">
          {lista.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className={`min-w-0 ${m.ativo ? "" : "opacity-60"}`}>
                <div className="break-words font-semibold text-mata-950">{m.nome}</div>
                <div className="text-sm text-stone-600">
                  <strong className="tabular-nums">{dinheiro(m.preco)}</strong> por {m.unidade}
                </div>
                {!m.ativo && <Tag valor="DESATIVADO" />}
              </div>
              <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                <button className={`${btn.secundario} px-3 py-1.5`} onClick={() => setForm({ material: m })}>
                  Editar
                </button>
                {admin && (
                  <button className={`${m.ativo ? btn.perigo : btn.secundario} px-3 py-1.5`} onClick={() => alternar(m)}>
                    {m.ativo ? "Desativar" : "Reativar"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!admin && <p className="mt-3 text-xs text-stone-500">Somente o administrador pode desativar ou reativar materiais.</p>}

      {form && <MaterialForm material={form.material} onFechar={() => setForm(null)} />}
    </>
  );
}
