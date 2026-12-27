"use client";

import { useMemo } from "react";
import type { Cliente } from "@/lib/types";
import { Combobox } from "./Combobox";

/**
 * Escolha do cliente: abre a lista ao tocar e filtra conforme a digitação.
 * Só permite clientes já cadastrados (o cadastro fica em Configurações → Clientes).
 */
export function ClienteSelect({
  clientes,
  valor,
  onChange,
  invalido,
}: {
  clientes: Cliente[];
  valor: string | null;
  onChange: (id: string | null) => void;
  invalido?: boolean;
}) {
  const opcoes = useMemo(
    () =>
      clientes.map((c) => ({
        valor: c.id,
        rotulo: c.nome,
        detalhe: [c.telefone, c.documento].filter(Boolean).join(" · ") || null,
        busca: [c.email],
      })),
    [clientes],
  );
  return (
    <Combobox
      opcoes={opcoes}
      valor={valor}
      onChange={onChange}
      invalido={invalido}
      rotuloAcessivel="Cliente"
      placeholder="Toque para escolher ou digite o nome"
      vazio={
        <>
          Nenhum cliente encontrado. Cadastre em{" "}
          <strong>Configurações → Clientes</strong>.
        </>
      }
    />
  );
}
