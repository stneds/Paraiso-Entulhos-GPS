/** Situações físicas da caixa usadas pelo app (o banco ainda aceita "RECOLHIDA" de registros antigos). */
export const SITUACOES = ["LOCADO", "RECOLHER", "DISPONÍVEL", "PENDÊNCIA"] as const;
export type Situacao = (typeof SITUACOES)[number] | "RECOLHIDA";

export type Alerta = Situacao | "VENCIDO" | "VENCE HOJE" | "SEM PRAZO" | "NO PRAZO";
export type SituacaoFinanceira = "A INFORMAR" | "SEM COBRANÇA" | "PAGO" | "PARCIAL" | "PENDENTE";

export const FORMAS_PAGAMENTO = ["PIX", "DINHEIRO", "CARTÃO DE CRÉDITO", "CARTÃO DE DÉBITO", "TRANSFERÊNCIA", "BOLETO", "OUTRO"] as const;
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number] | "NÃO INFORMADA";

export interface Gps {
  gps_lat: number | null;
  gps_lng: number | null;
  gps_precisao: number | null;
  gps_em: string | null;
}

/** Linha da tabela caixas: só a caixa física e a locação atual. */
export interface CaixaRow {
  id: string;
  codigo: string;
  situacao: Situacao;
  obs: string | null;
  locacao_id: string | null;
  atualizado_em?: string;
}

/** Caixa como as telas usam: a caixa + os dados da locação atual (quando houver). */
export interface Caixa extends CaixaRow, Gps {
  cliente: string | null;
  cliente_id: string | null;
  endereco: string | null;
  entrega: string | null;
  prazo: string | null;
  valor: number | null;
  locacao: Locacao | null;
}

export interface Cliente {
  id: string;
  nome: string;
  documento: string | null;
  telefone: string | null;
  email: string | null;
}

export interface Locacao extends Gps {
  id: string;
  caixa_id: string | null;
  caixa_codigo: string;
  cliente_id: string | null;
  /** Nome do cliente no momento da locação (o cadastro atual tem prioridade na tela). */
  cliente: string;
  endereco: string | null;
  entrega: string | null;
  prazo: string | null;
  valor: number | null;
  obs: string | null;
  status: "ativa" | "encerrada";
  recolhida_em: string | null;
  encerrada_em: string | null;
}

export interface Recebimento {
  id: string;
  locacao_id: string;
  data: string;
  valor: number;
  forma: FormaPagamento;
  obs: string | null;
}

/** Registros financeiros antigos, importados da planilha. */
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

export type Tabela = "caixas" | "locacoes" | "pagamentos" | "clientes" | "recebimentos";

export interface NovaLocacaoArgs {
  id: string;
  caixa_id: string;
  cliente_id: string;
  situacao: "LOCADO" | "RECOLHER";
  endereco: string | null;
  entrega: string;
  prazo: string | null;
  valor: number | null;
  obs: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_precisao: number | null;
  gps_em: string | null;
  recolher_anterior?: boolean;
  recolhida_em?: string;
  pagamento?: { id: string; data: string; valor: number; forma: FormaPagamento; obs?: string | null } | null;
}

/** Operação gravada na fila offline e reenviada quando a conexão volta. */
export type Operacao =
  | {
      uid: string;
      tipo: "insert" | "update" | "delete";
      tabela: Tabela;
      id: string;
      valores?: Record<string, unknown>;
      em: string;
    }
  | { uid: string; tipo: "rpc"; rpc: "nova_locacao"; args: NovaLocacaoArgs; em: string; tabela?: undefined }
  | { uid: string; tipo: "rpc"; rpc: "recolher_caixa"; args: { caixa_id: string; em: string }; em: string; tabela?: undefined };
