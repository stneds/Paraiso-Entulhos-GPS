export type Pagina = "inicio" | "buscar" | "caixas" | "mapa" | "recolher" | "financeiro" | "relatorios" | "historico" | "dados" | "clientes" | "materiais" | "backup" | "usuarios";

export type Navegar = (p: Pagina, filtro?: string) => void;

export const ITENS: { id: Pagina; rotulo: string; icone: string }[] = [
  { id: "inicio", rotulo: "Visão geral", icone: "◧" },
  { id: "buscar", rotulo: "Buscar", icone: "⌕" },
  { id: "caixas", rotulo: "Caixas", icone: "▦" },
  { id: "recolher", rotulo: "Recolher", icone: "⟲" },
  { id: "financeiro", rotulo: "Financeiro", icone: "$" },
  { id: "relatorios", rotulo: "Relatórios", icone: "▤" },
  { id: "historico", rotulo: "Histórico", icone: "◷" },
  { id: "dados", rotulo: "Dados e backup", icone: "⇩" },
];

export type ItemGrupo = {
  id: Pagina;
  rotulo: string;
  icone: string;
  soAdmin?: boolean;
};

/** Módulos que abrem como lista suspensa no menu. */
export const GRUPO_CAIXAS: ItemGrupo[] = [
  { id: "caixas", rotulo: "Controle de caixas", icone: "▤" },
  { id: "mapa", rotulo: "Mapa de caixas", icone: "⌖" },
];

export const GRUPO_CONFIG: ItemGrupo[] = [
  { id: "clientes", rotulo: "Clientes", icone: "☺" },
  { id: "materiais", rotulo: "Materiais", icone: "◈" },
  { id: "usuarios", rotulo: "Usuários", icone: "⚿", soAdmin: true },
  { id: "backup", rotulo: "Backup", icone: "⇩", soAdmin: true },
];

export const PAGINAS_CAIXAS = GRUPO_CAIXAS.map((c) => c.id);

export const BARRA_INFERIOR: Pagina[] = ["inicio", "buscar", "caixas", "recolher"];
