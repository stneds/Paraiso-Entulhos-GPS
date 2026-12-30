export type Pagina = "inicio" | "buscar" | "caixas" | "mapa" | "recolher" | "financeiro" | "relatorios" | "historico" | "clientes" | "materiais" | "backup" | "usuarios";

export type Navegar = (p: Pagina, filtro?: string) => void;

export const ITENS: { id: Pagina; rotulo: string; icone: string }[] = [
  { id: "inicio", rotulo: "Visão geral", icone: "◧" },
  { id: "buscar", rotulo: "Buscar", icone: "⌕" },
  { id: "caixas", rotulo: "Caixas", icone: "▦" },
  { id: "recolher", rotulo: "Recolher", icone: "⟲" },
  { id: "financeiro", rotulo: "Financeiro", icone: "$" },
  { id: "relatorios", rotulo: "Relatórios", icone: "▤" },
  { id: "historico", rotulo: "Histórico", icone: "◷" },
];

export type ItemGrupo = {
  id: Pagina;
  rotulo: string;
  icone: string;
  soAdmin?: boolean;
  /** Título do bloco dentro da lista; itens do mesmo bloco ficam juntos. */
  secao?: string;
};

/** Módulos que abrem como lista suspensa no menu. */
export const GRUPO_CAIXAS: ItemGrupo[] = [
  { id: "caixas", rotulo: "Controle de caixas", icone: "▤" },
  { id: "mapa", rotulo: "Mapa de caixas", icone: "⌖" },
];

export const GRUPO_CONFIG: ItemGrupo[] = [
  { id: "backup", rotulo: "Backup", icone: "⇩", soAdmin: true, secao: "Sistema" },
  { id: "usuarios", rotulo: "Usuários", icone: "⚿", soAdmin: true, secao: "Sistema" },
  { id: "clientes", rotulo: "Clientes", icone: "☺", secao: "Cadastros" },
  { id: "materiais", rotulo: "Materiais", icone: "◈", secao: "Cadastros" },
];

export const PAGINAS_CAIXAS = GRUPO_CAIXAS.map((c) => c.id);

export const BARRA_INFERIOR: Pagina[] = ["inicio", "buscar", "caixas", "recolher"];
