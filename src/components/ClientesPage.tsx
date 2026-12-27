"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Cliente } from "@/lib/types";
import {
  chaveCliente,
  dinheiro,
  financeiroLocacao,
  formatarDocumento,
  formatarTelefone,
  normalizar,
  soDigitos,
  validarDocumento,
  validarEmail,
  validarTelefone,
} from "@/lib/utils";
import { Cabecalho, Modal, Vazio, btn, campo, useUI } from "./ui";
import { CampoBusca, useSugestoesBusca } from "./Combobox";

interface Resumo {
  naRua: number;
  emAberto: number;
}

/** Cadastro de clientes: é daqui que as locações escolhem o cliente. */
export function ClientesPage() {
  const { clientes, locacoes, recebimentos, perfil, excluirCliente } = useStore();
  const sugestoes = useSugestoesBusca({ caixas: false });
  const { aviso, confirmar } = useUI();
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<{ cliente?: Cliente } | null>(null);
  const admin = perfil?.papel === "admin";

  // Caixas na rua e valor em aberto de cada cliente (locações carregadas = as em aberto).
  const resumo = useMemo(() => {
    const m = new Map<string, Resumo>();
    for (const l of locacoes) {
      if (!l.cliente_id) continue;
      const r = m.get(l.cliente_id) ?? { naRua: 0, emAberto: 0 };
      if (l.status === "ativa") r.naRua++;
      r.emAberto += financeiroLocacao(l, recebimentos).saldo ?? 0;
      m.set(l.cliente_id, r);
    }
    return m;
  }, [locacoes, recebimentos]);

  const lista = useMemo(() => {
    const t = normalizar(busca.trim());
    const digitos = soDigitos(busca);
    return clientes.filter(
      (c) => normalizar([c.nome, c.email].join(" ")).includes(t) || (digitos.length >= 3 && soDigitos([c.documento, c.telefone].join(" ")).includes(digitos)),
    );
  }, [clientes, busca]);

  async function excluir(c: Cliente) {
    const r = resumo.get(c.id);
    if (r && (r.naRua || r.emAberto)) {
      aviso(`${c.nome} tem ${r.naRua ? `${r.naRua} caixa(s) na rua` : ""}${r.naRua && r.emAberto ? " e " : ""}${r.emAberto ? `${dinheiro(r.emAberto)} em aberto` : ""}. Não é possível excluir.`);
      return;
    }
    if (!(await confirmar(`Deseja realmente excluir o cliente ${c.nome}? O histórico de locações dele continua nos relatórios.`, { confirmar: "Excluir", perigo: true }))) return;
    try {
      await excluirCliente(c.id);
      aviso("Cliente excluído.");
    } catch (e) {
      aviso((e as Error).message);
    }
  }

  return (
    <>
      <Cabecalho titulo="Clientes" descricao={`${clientes.length} cliente(s) cadastrado(s). As locações só podem usar clientes desta lista.`}>
        <button className={btn.primario} onClick={() => setForm({})}>
          + Novo cliente
        </button>
      </Cabecalho>

      <CampoBusca className="mb-3" valor={busca} onChange={setBusca} sugestoes={sugestoes} placeholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail" rotuloAcessivel="Buscar cliente" />

      {lista.length === 0 ? (
        <Vazio>{clientes.length ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado ainda."}</Vazio>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-mata-100 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="hidden bg-mata-50 text-xs font-semibold uppercase tracking-wide text-mata-800 md:table-header-group">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">CPF/CNPJ</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {lista.map((c) => {
                const r = resumo.get(c.id);
                return (
                  <tr key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-3 md:table-row md:p-0">
                    <td className="min-w-0 md:px-4 md:py-3">
                      <div className="break-words font-semibold text-mata-950">{c.nome}</div>
                      {r && (r.naRua > 0 || r.emAberto > 0) && (
                        <div className="mt-0.5 text-xs">
                          {r.naRua > 0 && <span className="text-sky-700">{r.naRua} na rua</span>}
                          {r.naRua > 0 && r.emAberto > 0 && " · "}
                          {r.emAberto > 0 && <span className="text-red-700">{dinheiro(r.emAberto)} em aberto</span>}
                        </div>
                      )}
                    </td>
                    <td className="col-start-1 text-xs text-stone-600 md:px-4 md:py-3 md:text-sm">
                      <span className="md:hidden">{c.documento ? `CPF/CNPJ ${c.documento}` : ""}</span>
                      <span className="hidden md:inline">{c.documento || "—"}</span>
                    </td>
                    <td className="col-start-1 text-xs text-stone-600 md:px-4 md:py-3 md:text-sm">{c.telefone || <span className="hidden md:inline">—</span>}</td>
                    <td className="col-start-1 break-all text-xs text-stone-600 md:px-4 md:py-3 md:text-sm">{c.email || <span className="hidden md:inline">—</span>}</td>
                    <td className="col-start-2 row-span-4 row-start-1 self-center md:px-4 md:py-3">
                      <div className="flex flex-col justify-end gap-1.5 sm:flex-row">
                        <button className={`${btn.secundario} px-3 py-1.5`} onClick={() => setForm({ cliente: c })}>
                          Editar
                        </button>
                        {admin && (
                          <button className={`${btn.perigo} px-3 py-1.5`} onClick={() => excluir(c)}>
                            Excluir
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!admin && <p className="mt-3 text-xs text-stone-500">Somente o administrador pode excluir clientes.</p>}

      {form && <ClienteForm cliente={form.cliente} onFechar={() => setForm(null)} />}
    </>
  );
}

function ClienteForm({ cliente, onFechar }: { cliente?: Cliente; onFechar: () => void }) {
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
          <input className={campo} type="tel" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: formatarTelefone(e.target.value) })} placeholder="(86) 99999-9999" />
        </label>
        <label className={`${rot} col-span-2`}>
          E-mail
          <input className={campo} type="email" inputMode="email" autoCapitalize="none" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Opcional" />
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
