"use client";

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import type { MaterialArgs, MaterialLocacao } from "@/lib/types";
import { dinheiro, totalMaterial, uid } from "@/lib/utils";
import { campo } from "@/components/ui";
import { Combobox } from "@/components/forms/Combobox";
import { Secao } from "./LocacaoForm";

/** Linha em edição: a quantidade fica como texto enquanto a pessoa digita. */
export type LinhaMaterial = Pick<MaterialLocacao, "id" | "material_id" | "nome" | "unidade" | "preco"> & { quantidade: string };

export const paraLinhas = (l: MaterialLocacao[]): LinhaMaterial[] =>
  l.map(({ id, material_id, nome, unidade, preco, quantidade }) => ({ id, material_id, nome, unidade, preco, quantidade: String(quantidade) }));

const total = (l: LinhaMaterial) => totalMaterial(Number(l.quantidade) || 0, l.preco);
export const totalLinhas = (l: LinhaMaterial[]) => l.reduce((a, m) => a + Math.round(total(m) * 100), 0) / 100;

/** Confere as quantidades e monta o que vai para o banco. */
export function validarLinhas(l: LinhaMaterial[], valorCaixa: number | null): MaterialArgs[] {
  if (l.length && valorCaixa == null) throw new Error("Com material na locação, informe o valor da caixa.");
  return l.map((m) => {
    const quantidade = Math.round(Number(m.quantidade) * 1000) / 1000;
    if (!Number.isFinite(quantidade) || quantidade <= 0) throw new Error(`Informe a quantidade de ${m.nome}.`);
    return { id: m.id, material_id: m.material_id, quantidade, preco: m.preco };
  });
}

/** Seção "Materiais (opcional)" da locação e da troca: só os cadastrados e ativos, com o preço do cadastro. */
export function MateriaisSecao({ linhas, onChange }: { linhas: LinhaMaterial[]; onChange: (l: LinhaMaterial[]) => void }) {
  const { materiais } = useStore();
  const ativos = useMemo(() => materiais.filter((m) => m.ativo), [materiais]);
  const opcoes = ativos.filter((m) => !linhas.some((l) => l.material_id === m.id)).map((m) => ({ valor: m.id, rotulo: m.nome, detalhe: `${dinheiro(m.preco)} por ${m.unidade}` }));

  function incluir(id: string | null) {
    const m = ativos.find((x) => x.id === id);
    if (m) onChange([...linhas, { id: uid(), material_id: m.id, nome: m.nome, unidade: m.unidade, preco: m.preco, quantidade: "1" }]);
  }

  return (
    <Secao titulo="Materiais (opcional)">
      {linhas.length > 0 && (
        <ul className="mb-3 space-y-2">
          {linhas.map((l) => (
            <li key={l.material_id} className="flex items-center gap-2 rounded-xl bg-white p-3 ring-1 ring-mata-100">
              <div className="min-w-0 flex-1">
                <div className="break-words text-sm font-bold text-mata-950">{l.nome}</div>
                <div className="text-xs text-stone-500">
                  {dinheiro(l.preco)} por {l.unidade}
                </div>
                <div className="text-sm font-semibold tabular-nums text-mata-900">{dinheiro(total(l))}</div>
              </div>
              <input
                className={`${campo} !w-20 text-center`}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                aria-label={`Quantidade de ${l.nome}`}
                value={l.quantidade}
                onChange={(e) => onChange(linhas.map((x) => (x.material_id === l.material_id ? { ...x, quantidade: e.target.value } : x)))}
              />
              <button
                type="button"
                className="grid size-10 shrink-0 place-items-center rounded-xl font-semibold text-red-700 hover:bg-red-50"
                aria-label={`Remover ${l.nome}`}
                onClick={() => onChange(linhas.filter((x) => x.material_id !== l.material_id))}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {ativos.length === 0 ? (
        <p className="text-sm text-stone-600">Nenhum material cadastrado. Cadastre em Configurações → Materiais.</p>
      ) : (
        opcoes.length > 0 && (
          // A chave limpa o campo depois de cada inclusão.
          <Combobox
            key={linhas.length}
            opcoes={opcoes}
            valor={null}
            onChange={incluir}
            placeholder="+ Incluir material"
            vazio="Nenhum material com esse nome."
            rotuloAcessivel="Incluir material"
          />
        )
      )}
    </Secao>
  );
}

/** Conta do formulário: caixa + materiais = total. */
export function ResumoValores({ caixa, materiais }: { caixa: number; materiais: number }) {
  return (
    <div className="mt-3 rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-mata-100">
      Caixa {dinheiro(caixa)} + materiais {dinheiro(materiais)} = <strong className="tabular-nums">{dinheiro(caixa + materiais)}</strong>
    </div>
  );
}
