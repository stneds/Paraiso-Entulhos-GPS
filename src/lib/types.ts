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
  materiais: MaterialLocacao[];
}

export interface Cliente {
  id: string;
  nome: string;
  documento: string | null;
  telefone: string | null;
  email: string | null;
}

/** Cadastro de materiais (Configurações → Materiais). Não é excluído, só desativado. */
export interface Material {
  id: string;
  nome: string;
  unidade: string;
  preco: number;
  ativo: boolean;
}

/** Material de uma locação, com nome, unidade e preço do dia em que entrou nela. */
export interface MaterialLocacao {
  id: string;
  locacao_id: string;
  material_id: string;
  nome: string;
  unidade: string;
  quantidade: number;
  preco: number;
  total: number;
}

/** O que vai para o banco: o preço é o que a pessoa viu ao lançar. */
export type MaterialArgs = Pick<MaterialLocacao, "id" | "material_id" | "quantidade" | "preco">;

/** Como a locação começou: lançada do zero ou por troca (devolvendo a mesma caixa ou levando outra). */
export type TipoLocacao = "locacao" | "troca_mesma" | "troca_outra";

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
  /** TOTAL a pagar: caixa + materiais (calculado no banco). */
  valor: number | null;
  /** Ausentes em dados salvos no aparelho antes da migração 010: use valorDaCaixa(). */
  valor_caixa?: number | null;
  valor_materiais?: number;
  obs: string | null;
  /** "cancelada" = lançada por engano: fica só no banco e no Histórico, fora das telas e relatórios. */
  status: "ativa" | "encerrada" | "cancelada";
  recolhida_em: string | null;
  encerrada_em: string | null;
  cancelada_em?: string | null;
  cancelamento_motivo?: string | null;
  /** Ausente em dados salvos no aparelho antes da migração 009 (= "locacao"). */
  tipo?: TipoLocacao;
  /** Locação recolhida para dar lugar a esta ("Recolher e lançar novo cliente" ou troca) e a situação da caixa naquele momento. */
  anterior_id?: string | null;
  anterior_situacao?: Situacao | null;
}

export interface Recebimento {
  id: string;
  locacao_id: string;
  data: string;
  valor: number;
  forma: FormaPagamento;
  obs: string | null;
}

export type LocacaoComRecebimentos = Locacao & { recebimentos: Recebimento[]; locacao_materiais?: MaterialLocacao[] };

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

export type Tabela = "caixas" | "locacoes" | "pagamentos" | "clientes" | "recebimentos" | "materiais" | "locacao_materiais";

export interface NovaLocacaoArgs {
  id: string;
  caixa_id: string;
  cliente_id: string;
  situacao: "LOCADO" | "RECOLHER";
  endereco: string | null;
  entrega: string;
  prazo: string | null;
  valor_caixa?: number | null;
  /** Só em operações gravadas na fila antes dos materiais: era o valor da caixa. */
  valor?: number | null;
  materiais?: MaterialArgs[];
  obs: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_precisao: number | null;
  gps_em: string | null;
  recolher_anterior?: boolean;
  recolhida_em?: string;
  pagamento?: { id: string; data: string; valor: number; forma: FormaPagamento; obs?: string | null } | null;
}

/** Troca de caixa: encerra a locação atual e cria outra para o mesmo cliente e endereço. */
export interface TrocarCaixaArgs {
  id: string;
  locacao_id: string;
  /** Igual à caixa atual = mesma caixa. */
  nova_caixa_id: string;
  coletada_em: string;
  entrega: string;
  prazo: string | null;
  valor_caixa?: number;
  /** Só em operações gravadas na fila antes dos materiais: era o valor da troca. */
  valor?: number;
  materiais?: MaterialArgs[];
  obs: string | null;
  pagamento?: NovaLocacaoArgs["pagamento"];
}

export interface EditarLocacaoArgs extends Gps {
  locacao_id: string;
  cliente_id: string | null;
  endereco: string | null;
  entrega: string | null;
  prazo: string | null;
  valor_caixa: number | null;
  obs: string | null;
  situacao?: "LOCADO" | "RECOLHER";
  /** Ausente = os materiais ficam como estão. */
  materiais?: MaterialArgs[];
  pagamento?: NovaLocacaoArgs["pagamento"];
}

/** Onde a caixa está depois do cancelamento: no pátio ou ainda no cliente anterior. */
export type DestinoCancelamento = "disponivel" | "reabrir";

export interface CancelarLocacaoArgs {
  locacao_id: string;
  destino: DestinoCancelamento;
  motivo: string;
  em: string;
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
  | { uid: string; tipo: "rpc"; rpc: "editar_locacao"; args: EditarLocacaoArgs; em: string; tabela?: undefined }
  | { uid: string; tipo: "rpc"; rpc: "trocar_caixa"; args: TrocarCaixaArgs; em: string; tabela?: undefined }
  | { uid: string; tipo: "rpc"; rpc: "recolher_caixa"; args: { caixa_id: string; em: string }; em: string; tabela?: undefined }
  | {
      uid: string;
      tipo: "rpc";
      rpc: "cancelar_locacao";
      args: CancelarLocacaoArgs;
      em: string;
      tabela?: undefined;
      /** Só para a tela: a locação reaberta pode não estar entre as carregadas (quitada ou sem valor). Não vai para o banco. */
      anterior?: LocacaoComRecebimentos;
    };
