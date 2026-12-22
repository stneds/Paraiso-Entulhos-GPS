export const SITUACOES = ["LOCADO", "RECOLHER", "DISPONÍVEL", "RECOLHIDA", "PENDÊNCIA"] as const;
export type Situacao = (typeof SITUACOES)[number];

export type Alerta = Situacao | "VENCIDO" | "VENCE HOJE" | "SEM PRAZO" | "NO PRAZO";
export type SituacaoFinanceira = "A INFORMAR" | "SEM COBRANÇA" | "PAGO" | "PARCIAL" | "PENDENTE";

export interface Gps {
  gps_lat: number | null;
  gps_lng: number | null;
  gps_precisao: number | null;
  gps_em: string | null;
}

export interface Caixa extends Gps {
  id: string;
  codigo: string;
  situacao: Situacao;
  entrega: string | null;
  prazo: string | null;
  cliente: string | null;
  endereco: string | null;
  data_pagamento: string | null;
  valor: number | null;
  obs: string | null;
  recolhida_em?: string | null;
  atualizado_em?: string;
}

export interface Locacao extends Gps {
  id: string;
  caixa_id: string | null;
  caixa_codigo: string;
  cliente: string;
  endereco: string | null;
  entrega: string | null;
  prazo: string | null;
  data_pagamento: string | null;
  valor: number | null;
  obs: string | null;
  recolhida_em?: string | null;
  encerrada_em?: string;
}

export interface Pagamento {
  id: string;
  cliente: string;
  quantidade: number | null;
  data_pagamento: string | null;
  devido: number | null;
  pago: number | null;
  obs: string | null;
}

export interface Historico {
  id: number;
  em: string;
  autor: string | null;
  acao: string;
  detalhe: string;
}

export interface Perfil {
  user_id: string;
  nome: string;
  papel: "admin" | "operador";
  trocar_senha?: boolean;
}

export type Tabela = "caixas" | "locacoes" | "pagamentos";

/** Operação gravada na fila offline e reenviada quando a conexão volta. */
export interface Operacao {
  uid: string;
  tabela: Tabela;
  tipo: "insert" | "update" | "delete";
  id: string;
  valores?: Record<string, unknown>;
  em: string;
}
