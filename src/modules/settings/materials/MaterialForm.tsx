"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Material } from "@/lib/types";
import { chaveCliente } from "@/lib/utils";
import { Modal, btn, campo, useUI } from "@/components/ui";

export function MaterialForm({ material, onFechar }: { material?: Material; onFechar: () => void }) {
  const { materiais, salvarMaterial } = useStore();
  const { aviso } = useUI();
  const [f, setF] = useState({ nome: material?.nome ?? "", unidade: material?.unidade ?? "caixa", preco: material ? String(material.preco) : "" });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    try {
      const nome = f.nome.trim().replace(/\s+/g, " ");
      if (!nome) throw new Error("Informe o nome do material.");
      const igual = materiais.find((m) => m.id !== material?.id && chaveCliente(m.nome) === chaveCliente(nome));
      if (igual) throw new Error(`Já existe o material “${igual.nome}”${igual.ativo ? "" : " (desativado)"}.`);
      const unidade = f.unidade.trim().replace(/\s+/g, " ") || "caixa";
      const preco = Math.round(Number(f.preco) * 100) / 100;
      if (f.preco === "" || !Number.isFinite(preco) || preco < 0) throw new Error("Informe o preço.");

      setSalvando(true);
      await salvarMaterial(material?.id ?? null, { nome, unidade, preco });
      aviso(material ? "Material atualizado." : "Material cadastrado.");
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const rot = "flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900";
  return (
    <Modal aberto titulo={material ? "Editar material" : "Novo material"} onFechar={onFechar}>
      <form onSubmit={salvar} className="grid grid-cols-2 gap-3" noValidate>
        <label className={`${rot} col-span-2`}>
          Nome do material *
          <input className={campo} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={80} placeholder="ex.: Areia" autoFocus />
        </label>
        <label className={rot}>
          Preço (R$) *
          <input
            className={campo}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="0,00"
            value={f.preco}
            onChange={(e) => setF({ ...f, preco: e.target.value })}
          />
        </label>
        <label className={rot}>
          Unidade
          <input className={campo} value={f.unidade} onChange={(e) => setF({ ...f, unidade: e.target.value })} maxLength={30} placeholder="caixa" />
        </label>
        {material && <p className="col-span-2 text-xs text-stone-500">O novo preço vale para os próximos lançamentos. Locações já lançadas não mudam.</p>}
        {erro && (
          <p role="alert" className="col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {erro}
          </p>
        )}
        <div className="col-span-2 mt-1 flex gap-2">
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
