"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Caixa, Situacao } from "@/lib/types";
import { mesmaCaixa, normalizarCodigo } from "@/lib/utils";
import { Modal, btn, campo, useUI } from "@/components/ui";
import { LocacaoForm } from "./LocacaoForm";
import { CancelarLocacao } from "./CancelarLocacao";
import { TrocarCaixa } from "./TrocarCaixa";

/** Cadastro de caixa: só a identificação. A caixa nasce DISPONÍVEL. */
export function NovaCaixa({ onFechar }: { onFechar: () => void }) {
  const { caixas, criarCaixa } = useStore();
  const { aviso } = useUI();
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const codigo = normalizarCodigo(nome);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    try {
      if (!codigo) throw new Error("Informe o nome da caixa.");
      const igual = caixas.find((c) => mesmaCaixa(c.codigo, codigo));
      if (igual) throw new Error(`Já existe a ${igual.codigo}.`);
      setSalvando(true);
      await criarCaixa(codigo);
      aviso(`${codigo} cadastrada como disponível.`);
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal aberto titulo="Nova caixa" onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-3">
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
          Nome da caixa
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="ex.: caixa 106" autoFocus maxLength={70} autoCapitalize="none" />
        </label>
        {codigo && (
          <p className="rounded-xl bg-mata-50 px-3 py-2 text-sm text-mata-900">
            Será salva como <strong className="capitalize">{codigo}</strong>, com situação <strong>DISPONÍVEL</strong>.
          </p>
        )}
        {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="flex gap-2">
          <button type="button" className={`${btn.secundario} ml-auto flex-1 sm:flex-none`} onClick={onFechar}>
            Cancelar
          </button>
          <button className={`${btn.primario} flex-1 sm:flex-none`} disabled={salvando}>
            {salvando ? "Salvando…" : "Cadastrar caixa"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Edição da caixa física (sem locação): nome, situação e anotação de pendência. */
export function EditarCaixa({ caixa, onFechar }: { caixa: Caixa; onFechar: () => void }) {
  const { caixas, editarCaixa, excluirCaixa, perfil } = useStore();
  const { aviso, confirmar } = useUI();
  const [nome, setNome] = useState(caixa.codigo);
  const [situacao, setSituacao] = useState<Situacao>(caixa.situacao === "PENDÊNCIA" ? "PENDÊNCIA" : "DISPONÍVEL");
  const [obs, setObs] = useState(caixa.obs ?? "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const codigo = normalizarCodigo(nome);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    try {
      if (!codigo) throw new Error("Informe o nome da caixa.");
      const igual = caixas.find((c) => c.id !== caixa.id && mesmaCaixa(c.codigo, codigo));
      if (igual) throw new Error(`Já existe a ${igual.codigo}.`);
      setSalvando(true);
      await editarCaixa(caixa.id, {
        codigo,
        situacao,
        obs: situacao === "PENDÊNCIA" ? obs.trim() || null : null,
      });
      aviso("Caixa atualizada.");
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!(await confirmar(`Excluir definitivamente a ${caixa.codigo}? O histórico de locações dela é mantido nos relatórios.`, { confirmar: "Excluir", perigo: true }))) return;
    try {
      await excluirCaixa(caixa.id);
      aviso("Caixa excluída.");
      onFechar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <Modal aberto titulo={`Editar ${caixa.codigo}`} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-3">
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
          Nome da caixa
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={70} autoCapitalize="none" />
          {codigo && codigo !== caixa.codigo && <span className="text-xs font-normal text-stone-500">Será salva como “{codigo}”.</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
          Situação
          <select className={campo} value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao)}>
            <option value="DISPONÍVEL">DISPONÍVEL</option>
            <option value="PENDÊNCIA">PENDÊNCIA (manutenção, extraviada…)</option>
          </select>
        </label>
        {situacao === "PENDÊNCIA" && (
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-mata-900">
            Motivo da pendência
            <textarea className={`${campo} min-h-20`} value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
        )}
        <p className="text-xs text-stone-500">Para alugar a caixa, use o botão “Nova locação” no cartão dela.</p>
        {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="flex flex-wrap gap-2">
          {perfil?.papel === "admin" && (
            <button type="button" className={btn.perigo} onClick={excluir}>
              Excluir
            </button>
          )}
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

export type AberturaCaixa =
  { tipo: "nova" } | { tipo: "editar"; caixa: Caixa } | { tipo: "locacao"; caixa: Caixa; editar?: boolean } | { tipo: "trocar"; caixa: Caixa } | { tipo: "cancelar"; caixa: Caixa };

/** Abre a janela certa: cadastro, edição da caixa, locação (nova / editar), troca ou cancelamento do lançamento. */
export function JanelaCaixa({ abertura, onFechar }: { abertura: AberturaCaixa; onFechar: () => void }) {
  if (abertura.tipo === "nova") return <NovaCaixa onFechar={onFechar} />;
  if (abertura.tipo === "locacao") return <LocacaoForm caixa={abertura.caixa} editar={abertura.editar} onFechar={onFechar} />;
  if (abertura.tipo === "trocar") return <TrocarCaixa caixa={abertura.caixa} onFechar={onFechar} />;
  if (abertura.tipo === "cancelar") return <CancelarLocacao caixa={abertura.caixa} onVoltar={onFechar} onConcluido={onFechar} />;
  // Caixa na rua: "Editar" mexe na locação atual.
  if (abertura.caixa.locacao) return <LocacaoForm caixa={abertura.caixa} editar onFechar={onFechar} />;
  return <EditarCaixa caixa={abertura.caixa} onFechar={onFechar} />;
}
