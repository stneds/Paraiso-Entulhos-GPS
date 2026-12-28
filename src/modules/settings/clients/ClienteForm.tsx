"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Cliente } from "@/lib/types";
import { chaveCliente, formatarDocumento, formatarTelefone, soDigitos, validarDocumento, validarEmail, validarTelefone } from "@/lib/utils";
import { Modal, btn, campo, useUI } from "@/components/ui";

export function ClienteForm({ cliente, onFechar }: { cliente?: Cliente; onFechar: () => void }) {
  const { clientes, salvarCliente } = useStore();
  const { aviso } = useUI();
  const [f, setF] = useState({
    nome: cliente?.nome ?? "",
    documento: cliente?.documento ?? "",
    telefone: cliente?.telefone ?? "",
    email: cliente?.email ?? "",
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    try {
      const nome = f.nome.trim().replace(/\s+/g, " ");
      if (!nome) throw new Error("Informe o nome do cliente.");
      const erroCampo = validarDocumento(f.documento) || validarTelefone(f.telefone) || validarEmail(f.email);
      if (erroCampo) throw new Error(erroCampo);
      const mesmoNome = clientes.find((c) => c.id !== cliente?.id && chaveCliente(c.nome) === chaveCliente(nome));
      if (mesmoNome) throw new Error(`Já existe o cliente “${mesmoNome.nome}”.`);
      const doc = soDigitos(f.documento);
      const mesmoDoc = doc && clientes.find((c) => c.id !== cliente?.id && soDigitos(c.documento ?? "") === doc);
      if (mesmoDoc) throw new Error(`Este CPF/CNPJ já pertence a “${mesmoDoc.nome}”.`);

      setSalvando(true);
      await salvarCliente(cliente?.id ?? null, {
        nome,
        documento: f.documento.trim() ? formatarDocumento(f.documento) : null,
        telefone: f.telefone.trim() ? formatarTelefone(f.telefone) : null,
        email: f.email.trim().toLowerCase() || null,
      });
      aviso(cliente ? "Cliente atualizado." : "Cliente cadastrado.");
      onFechar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const rot = "flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-mata-900";
  return (
    <Modal aberto titulo={cliente ? "Editar cliente" : "Novo cliente"} onFechar={onFechar}>
      <form onSubmit={salvar} className="grid grid-cols-2 gap-3" noValidate>
        <label className={`${rot} col-span-2`}>
          Nome do cliente *
          <input className={campo} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={120} autoCapitalize="characters" autoFocus />
        </label>
        <label className={`${rot} col-span-2 sm:col-span-1`}>
          CPF/CNPJ
          <input className={campo} inputMode="numeric" value={f.documento} onChange={(e) => setF({ ...f, documento: formatarDocumento(e.target.value) })} placeholder="Opcional" />
        </label>
        <label className={`${rot} col-span-2 sm:col-span-1`}>
          Telefone
          <input
            className={campo}
            type="tel"
            inputMode="tel"
            value={f.telefone}
            onChange={(e) => setF({ ...f, telefone: formatarTelefone(e.target.value) })}
            placeholder="(86) 99999-9999"
          />
        </label>
        <label className={`${rot} col-span-2`}>
          E-mail
          <input
            className={campo}
            type="email"
            inputMode="email"
            autoCapitalize="none"
            value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })}
            placeholder="Opcional"
          />
        </label>
        {erro && <p className="col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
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
