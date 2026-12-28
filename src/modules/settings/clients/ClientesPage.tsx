"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { Cliente } from "@/lib/types";
import { dinheiro, financeiroLocacao, normalizar, soDigitos } from "@/lib/utils";
import { Cabecalho, Vazio, btn, useUI } from "@/components/ui";
import { CampoBusca, useSugestoesBusca } from "@/components/forms/Combobox";
import { ClienteForm } from "./ClienteForm";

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
    return clientes.filter((c) => normalizar([c.nome, c.email].join(" ")).includes(t) || (digitos.length >= 3 && soDigitos([c.documento, c.telefone].join(" ")).includes(digitos)));
  }, [clientes, busca]);

  async function excluir(c: Cliente) {
    const r = resumo.get(c.id);
    if (r && (r.naRua || r.emAberto)) {
      aviso(
        `${c.nome} tem ${r.naRua ? `${r.naRua} caixa(s) na rua` : ""}${r.naRua && r.emAberto ? " e " : ""}${r.emAberto ? `${dinheiro(r.emAberto)} em aberto` : ""}. Não é possível excluir.`,
      );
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

      <CampoBusca
        className="mb-3"
        valor={busca}
        onChange={setBusca}
        sugestoes={sugestoes}
        placeholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail"
        rotuloAcessivel="Buscar cliente"
      />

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
