"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type {
  Caixa,
  CaixaRow,
  CancelarLocacaoArgs,
  Cliente,
  EditarLocacaoArgs,
  FormaPagamento,
  Historico,
  Locacao,
  LocacaoComRecebimentos,
  Material,
  MaterialArgs,
  MaterialLocacao,
  NovaLocacaoArgs,
  Operacao,
  Pagamento,
  Perfil,
  Recebimento,
  Situacao,
  Tabela,
  TrocarCaixaArgs,
} from "@/lib/types";
import { estaDisponivel, podeTrocar, somaMateriais, totalMaterial, uid } from "@/lib/utils";
import { useUI } from "@/components/ui";

const CACHE_KEY = "paraiso-cache-v2";
const FILA_KEY = "paraiso-fila-v1";
const LOGIN_KEY = "paraiso-login-em";
export const SESSAO_EXPIRADA_KEY = "paraiso-sessao-expirada";

/**
 * Login diário: a sessão vale até as 23:59 (hora do aparelho) do dia em que a pessoa entrou.
 * Retorna o último 23:59 já passado.
 */
export function ultimoCorte(agora = new Date()): Date {
  const corte = new Date(agora);
  corte.setHours(23, 59, 0, 0);
  if (agora < corte) corte.setDate(corte.getDate() - 1);
  return corte;
}

/** O login deste aparelho é anterior ao último 23:59? (Sem registro: começa a contar agora.) */
function sessaoVencida(): boolean {
  const em = localStorage.getItem(LOGIN_KEY);
  if (!em) {
    localStorage.setItem(LOGIN_KEY, new Date().toISOString());
    return false;
  }
  return new Date(em) < ultimoCorte();
}

interface Dados {
  caixas: CaixaRow[];
  /** Locações em aberto: na rua ou com valor a receber (as encerradas e quitadas são buscadas sob demanda). */
  locacoes: Locacao[];
  recebimentos: Recebimento[];
  clientes: Cliente[];
  pagamentos: Pagamento[];
  materiais: Material[];
  /** Materiais das locações em aberto. */
  locacao_materiais: MaterialLocacao[];
}
const VAZIO: Dados = { caixas: [], locacoes: [], recebimentos: [], clientes: [], pagamentos: [], materiais: [], locacao_materiais: [] };

export type CamposCliente = Omit<Cliente, "id">;
export type CamposMaterial = Pick<Material, "nome" | "unidade" | "preco">;
export type CamposLocacao = Omit<EditarLocacaoArgs, "locacao_id" | "situacao" | "pagamento">;
export interface NovoRecebimento {
  data: string;
  valor: number;
  forma: FormaPagamento;
  obs?: string | null;
}
type PagamentoCampos = Omit<Pagamento, "id">;

interface Store {
  caixas: Caixa[];
  /** Locações em aberto (sem as canceladas). */
  locacoes: Locacao[];
  /** Ids cancelados neste aparelho e ainda não enviados. */
  canceladas: Set<string>;
  recebimentos: Recebimento[];
  clientes: Cliente[];
  clientesPorId: Map<string, Cliente>;
  pagamentos: Pagamento[];
  /** Cadastro completo, com os desativados. */
  materiais: Material[];
  /** Materiais de cada locação em aberto. */
  materiaisPorLocacao: Map<string, MaterialLocacao[]>;
  pronto: boolean;
  session: Session | null;
  perfil: Perfil | null;
  modoOffline: boolean;
  historico: Historico[];
  online: boolean;
  pendentes: Operacao[];
  sincronizando: boolean;
  erroSync: string;
  ultimaAtualizacao: string | null;
  entrar(email: string, senha: string): Promise<void>;
  sair(): Promise<void>;
  recarregar(): Promise<void>;
  sincronizar(): Promise<void>;
  criarCaixa(codigo: string): Promise<void>;
  editarCaixa(id: string, campos: { codigo: string; situacao: Situacao; obs: string | null }): Promise<void>;
  excluirCaixa(id: string): Promise<void>;
  novaLocacao(args: Omit<NovaLocacaoArgs, "id">): Promise<void>;
  editarLocacao(locacaoId: string, campos: CamposLocacao, opcoes?: { situacao?: "LOCADO" | "RECOLHER"; pagamento?: NovoRecebimento | null }): Promise<void>;
  recolher(caixaId: string): Promise<void>;
  /** Troca a caixa do cliente. Falha se o servidor recusar; devolve false se ficou na fila para enviar depois. */
  trocarCaixa(args: Omit<TrocarCaixaArgs, "id">): Promise<boolean>;
  /** Desfaz uma locação lançada por engano. "anterior" é obrigatória para reabrir. Falha se o servidor recusar. */
  cancelarLocacao(args: Omit<CancelarLocacaoArgs, "em">, anterior?: LocacaoComRecebimentos): Promise<void>;
  registrarRecebimento(locacaoId: string, r: NovoRecebimento, valorLocacao?: number): Promise<void>;
  excluirRecebimento(id: string): Promise<void>;
  salvarCliente(id: string | null, campos: CamposCliente): Promise<string>;
  excluirCliente(id: string): Promise<void>;
  salvarMaterial(id: string | null, campos: CamposMaterial): Promise<void>;
  /** Desativa ou reativa (só administrador; o banco também confere). */
  ativarMaterial(id: string, ativo: boolean): Promise<void>;
  salvarPagamento(id: string | null, campos: PagamentoCampos): Promise<void>;
  excluirPagamento(id: string): Promise<void>;
  descartarPendentes(): Promise<void>;
  recarregarPerfil(): Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore fora do StoreProvider");
  return s;
}

// ---------------------------------------------------------------------
function lerJSON<T>(chave: string, padrao: T): T {
  try {
    const raw = localStorage.getItem(chave);
    return raw ? (JSON.parse(raw) as T) : padrao;
  } catch {
    return padrao;
  }
}
function gravarJSON(chave: string, valor: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    /* armazenamento cheio ou bloqueado */
  }
}

type OpTabela = Extract<Operacao, { tipo: "insert" | "update" | "delete" }>;

const op = (tabela: Tabela, tipo: OpTabela["tipo"], id: string, valores?: Record<string, unknown>): OpTabela => ({
  uid: uid(),
  tabela,
  tipo,
  id,
  valores,
  em: new Date().toISOString(),
});

/** Locação nova na tela: valor da caixa + materiais, como o banco calcula. */
function abrirLocacao(d: Dados, id: string, args: { valor_caixa?: number | null; valor?: number | null; materiais?: MaterialArgs[] }) {
  const valor_caixa = args.valor_caixa !== undefined ? args.valor_caixa : (args.valor ?? null);
  const linhas = linhasMateriais(d, id, args.materiais ?? []);
  const valor_materiais = somaMateriais(linhas);
  return {
    valores: { valor: somarValor(valor_caixa, valor_materiais), valor_caixa, valor_materiais },
    ops: linhas.map(({ id: lid, ...l }) => op("locacao_materiais", "insert", lid, l)),
  };
}

const somarValor = (caixa: number | null, materiais: number) => (caixa == null ? null : Math.round((caixa + materiais) * 100) / 100);

/** Material que já estava na locação mantém nome e preço; só a quantidade muda. */
function linhasMateriais(d: Dados, locacao_id: string, itens: MaterialArgs[]): MaterialLocacao[] {
  return itens.map((i) => {
    const antes = d.locacao_materiais.find((m) => m.locacao_id === locacao_id && m.material_id === i.material_id);
    const cadastro = d.materiais.find((m) => m.id === i.material_id);
    const base = antes ?? { id: i.id, locacao_id, material_id: i.material_id, nome: cadastro?.nome ?? "Material", unidade: cadastro?.unidade ?? "", preco: i.preco };
    return { ...base, quantidade: i.quantidade, total: totalMaterial(i.quantidade, base.preco) };
  });
}

/** Traduz uma operação em transação para as mudanças equivalentes nas tabelas (para a tela responder na hora). */
function expandir(o: Operacao, d: Dados): OpTabela[] {
  if (o.tipo !== "rpc") return [o];
  if (o.rpc === "cancelar_locacao") {
    const l = d.locacoes.find((x) => x.id === o.args.locacao_id);
    const c = d.caixas.find((x) => x.locacao_id === o.args.locacao_id);
    if (!l || !c || l.status !== "ativa") return [];
    const ops: OpTabela[] = [op("locacoes", "update", l.id, { status: "cancelada", cancelada_em: o.args.em, cancelamento_motivo: o.args.motivo })];
    if (o.args.destino === "disponivel" || !l.anterior_id) {
      ops.push(op("caixas", "update", c.id, { situacao: "DISPONÍVEL", locacao_id: null, obs: null }));
      return ops;
    }
    if (o.anterior && !d.locacoes.some((x) => x.id === l.anterior_id)) {
      const { id, recebimentos, locacao_materiais, ...resto } = o.anterior;
      ops.push(op("locacoes", "insert", id, resto));
      for (const { id: mid, ...m } of locacao_materiais ?? []) ops.push(op("locacao_materiais", "insert", mid, m));
      for (const { id: rid, ...r } of recebimentos) ops.push(op("recebimentos", "insert", rid, r));
    }
    // Troca por outra caixa: a nova volta ao pátio e a anterior retorna para a caixa original.
    const origem = l.tipo === "troca_outra" ? (d.locacoes.find((x) => x.id === l.anterior_id) ?? o.anterior)?.caixa_id : c.id;
    if (!origem) return [];
    if (origem !== c.id) ops.push(op("caixas", "update", c.id, { situacao: "DISPONÍVEL", locacao_id: null, obs: null }));
    ops.push(
      op("locacoes", "update", l.anterior_id, { status: "ativa", recolhida_em: null, encerrada_em: null }),
      op("caixas", "update", origem, { situacao: l.anterior_situacao ?? "LOCADO", locacao_id: l.anterior_id, obs: null }),
    );
    return ops;
  }
  if (o.rpc === "editar_locacao") {
    const { locacao_id, situacao, materiais, pagamento, ...campos } = o.args;
    const l = d.locacoes.find((x) => x.id === locacao_id);
    if (!l || l.status === "cancelada") return [];
    const ops: OpTabela[] = [];
    const antes = d.locacao_materiais.filter((m) => m.locacao_id === locacao_id);
    const linhas = materiais ? linhasMateriais(d, locacao_id, materiais) : antes;
    if (materiais) {
      for (const m of antes) if (!linhas.some((x) => x.id === m.id)) ops.push(op("locacao_materiais", "delete", m.id));
      for (const { id, ...m } of linhas) ops.push(op("locacao_materiais", "insert", id, m));
    }
    const valor_materiais = somaMateriais(linhas);
    const cliente = d.clientes.find((c) => c.id === campos.cliente_id);
    ops.push(
      op("locacoes", "update", locacao_id, { ...campos, ...(cliente ? { cliente: cliente.nome } : {}), valor: somarValor(campos.valor_caixa, valor_materiais), valor_materiais }),
    );
    const caixa = d.caixas.find((c) => c.locacao_id === locacao_id);
    if (caixa && situacao && caixa.situacao !== situacao) ops.push(op("caixas", "update", caixa.id, { situacao }));
    if (pagamento) {
      const { id, ...resto } = pagamento;
      ops.push(op("recebimentos", "insert", id, { ...resto, locacao_id }));
    }
    return ops;
  }
  if (o.rpc === "trocar_caixa") {
    const a = o.args;
    const novo = abrirLocacao(d, a.id, a);
    const l = d.locacoes.find((x) => x.id === a.locacao_id);
    const atual = d.caixas.find((x) => x.locacao_id === a.locacao_id);
    const nova = d.caixas.find((x) => x.id === a.nova_caixa_id);
    if (!l || !atual || !nova || l.status !== "ativa") return [];
    const mesma = nova.id === atual.id;
    // Outro aparelho pegou a caixa antes: o servidor vai recusar, então a tela não mostra a troca.
    if (!mesma && !estaDisponivel(nova)) return [];
    const ops: OpTabela[] = [
      op("locacoes", "update", l.id, { status: "encerrada", recolhida_em: a.coletada_em, encerrada_em: o.em }),
      op("locacoes", "insert", a.id, {
        caixa_id: nova.id,
        caixa_codigo: nova.codigo,
        cliente_id: l.cliente_id,
        cliente: l.cliente,
        endereco: l.endereco,
        gps_lat: l.gps_lat,
        gps_lng: l.gps_lng,
        gps_precisao: l.gps_precisao,
        gps_em: l.gps_em,
        entrega: a.entrega,
        prazo: a.prazo,
        ...novo.valores,
        obs: a.obs,
        status: "ativa",
        recolhida_em: null,
        encerrada_em: null,
        tipo: mesma ? "troca_mesma" : "troca_outra",
        anterior_id: l.id,
        anterior_situacao: atual.situacao,
      }),
      ...novo.ops,
    ];
    if (!mesma) ops.push(op("caixas", "update", atual.id, { situacao: "DISPONÍVEL", locacao_id: null, obs: null }));
    ops.push(op("caixas", "update", nova.id, { situacao: "LOCADO", locacao_id: a.id, obs: null }));
    if (a.pagamento) {
      const { id, ...resto } = a.pagamento;
      ops.push(op("recebimentos", "insert", id, { ...resto, locacao_id: a.id }));
    }
    return ops;
  }
  const caixa = d.caixas.find((c) => c.id === o.args.caixa_id);
  if (!caixa) return [];
  if (o.rpc === "recolher_caixa") {
    const ops: OpTabela[] = [op("caixas", "update", caixa.id, { situacao: "DISPONÍVEL", locacao_id: null, obs: null })];
    if (caixa.locacao_id) ops.unshift(op("locacoes", "update", caixa.locacao_id, { status: "encerrada", recolhida_em: o.args.em, encerrada_em: o.args.em }));
    return ops;
  }
  const a = o.args;
  const novo = abrirLocacao(d, a.id, a);
  const ops: OpTabela[] = [];
  const recolhe = !!caixa.locacao_id && !!a.recolher_anterior;
  if (caixa.locacao_id && recolhe) ops.push(op("locacoes", "update", caixa.locacao_id, { status: "encerrada", recolhida_em: a.recolhida_em ?? o.em, encerrada_em: o.em }));
  const cliente = d.clientes.find((c) => c.id === a.cliente_id);
  ops.push(
    op("locacoes", "insert", a.id, {
      caixa_id: caixa.id,
      caixa_codigo: caixa.codigo,
      cliente_id: a.cliente_id,
      cliente: cliente?.nome ?? "",
      endereco: a.endereco,
      entrega: a.entrega,
      prazo: a.prazo,
      ...novo.valores,
      obs: a.obs,
      gps_lat: a.gps_lat,
      gps_lng: a.gps_lng,
      gps_precisao: a.gps_precisao,
      gps_em: a.gps_em,
      status: "ativa",
      recolhida_em: null,
      encerrada_em: null,
      tipo: "locacao",
      anterior_id: recolhe ? caixa.locacao_id : null,
      anterior_situacao: recolhe ? caixa.situacao : null,
    }),
    ...novo.ops,
    op("caixas", "update", caixa.id, { situacao: a.situacao, locacao_id: a.id, obs: null }),
  );
  if (a.pagamento) {
    const { id, ...resto } = a.pagamento;
    ops.push(op("recebimentos", "insert", id, { ...resto, locacao_id: a.id }));
  }
  return ops;
}

/** Aplica operações sobre uma cópia dos dados (usado na edição otimista e na fila offline). */
function aplicar(dados: Dados, ops: Operacao[]): Dados {
  const next: Dados = {
    caixas: [...dados.caixas],
    locacoes: [...dados.locacoes],
    recebimentos: [...dados.recebimentos],
    clientes: [...dados.clientes],
    pagamentos: [...dados.pagamentos],
    materiais: [...dados.materiais],
    locacao_materiais: [...dados.locacao_materiais],
  };
  for (const o of ops) {
    for (const t of expandir(o, next)) {
      const lista = next[t.tabela] as unknown as Record<string, unknown>[];
      const i = lista.findIndex((x) => x.id === t.id);
      if (t.tipo === "delete") {
        if (i >= 0) lista.splice(i, 1);
        if (t.tabela === "locacoes") {
          next.recebimentos = next.recebimentos.filter((r) => r.locacao_id !== t.id);
          next.locacao_materiais = next.locacao_materiais.filter((m) => m.locacao_id !== t.id);
        }
      } else if (t.tipo === "insert") {
        const row = { id: t.id, ...t.valores };
        if (i >= 0) lista[i] = row;
        else lista.push(row);
      } else if (i >= 0) {
        lista[i] = { ...lista[i], ...t.valores };
        // Gravação só do total ("Informar pagamento" ou operação antiga da fila): o banco ajusta o valor da caixa.
        if (t.tabela === "locacoes" && t.valores && "valor" in t.valores && !("valor_caixa" in t.valores)) {
          const l = lista[i] as unknown as Locacao;
          l.valor_caixa = l.valor == null ? null : somarValor(l.valor, -(l.valor_materiais ?? 0));
        }
      }
    }
  }
  next.caixas.sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
  next.clientes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  next.materiais.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return next;
}

function erroDeRede(msg: string) {
  return (typeof navigator !== "undefined" && !navigator.onLine) || /fetch|network|timeout|conex/i.test(msg);
}

function mensagemErro(msg: string): string {
  if (/caixas_codigo|caixas.*duplicate|duplicate key.*codigo/i.test(msg)) return "Já existe uma caixa com essa identificação.";
  if (/clientes_nome_unico/i.test(msg)) return "Já existe um cliente com esse nome.";
  if (/materiais_nome_unico/i.test(msg)) return "Já existe um material com esse nome.";
  if (/duplicate key/i.test(msg)) return "Registro duplicado.";
  if (/prazo_apos_entrega/i.test(msg)) return "O prazo não pode ser anterior à entrega.";
  if (/cancelar_locacao.*schema cache/i.test(msg)) return "O banco ainda não foi atualizado para cancelar lançamentos (migração 008).";
  if (/trocar_caixa.*schema cache/i.test(msg)) return "O banco ainda não foi atualizado para trocar caixas (migração 009).";
  if (/(editar_locacao|materiais).*schema cache/i.test(msg)) return "O banco ainda não foi atualizado para os materiais (migração 010).";
  if (/row-level security|permission denied/i.test(msg)) return "Sua conta não tem permissão para esta ação.";
  return msg;
}

class ErroRede extends Error {}

async function enviar(o: Operacao) {
  const sb = supabase();
  let error: { message: string } | null;
  if (o.tipo === "rpc") {
    ({ error } = await sb.rpc(o.rpc, { p: o.args }));
  } else {
    const db = sb.from(o.tabela);
    // Reenvio do cadastro de um material não desfaz um preço alterado depois.
    ({ error } =
      o.tipo === "delete"
        ? await db.delete().eq("id", o.id)
        : o.tipo === "insert"
          ? await db.upsert({ id: o.id, ...o.valores }, { ignoreDuplicates: o.tabela === "materiais" })
          : await db.update(o.valores!).eq("id", o.id));
  }
  if (error) {
    if (erroDeRede(error.message)) throw new ErroRede(error.message);
    throw new Error(mensagemErro(error.message));
  }
}

const CAMPOS_CAIXA = "id,codigo,situacao,obs,locacao_id,atualizado_em";

// ---------------------------------------------------------------------
export function StoreProvider({ children }: { children: ReactNode }) {
  const { aviso } = useUI();
  const [pronto, setPronto] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [servidor, setServidor] = useState<Dados>(VAZIO);
  const [historico, setHistorico] = useState<Historico[]>([]);
  const [pendentes, setPendentes] = useState<Operacao[]>([]);
  const [online, setOnline] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [erroSync, setErroSync] = useState("");
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<string | null>(null);
  const filaRef = useRef<Operacao[]>([]);
  const syncRef = useRef<Promise<void> | null>(null);
  /** Motivo das operações recusadas pelo servidor, para quem as pediu poder avisar. */
  const recusadasRef = useRef(new Map<string, string>());

  const setFila = useCallback((f: Operacao[]) => {
    filaRef.current = f;
    setPendentes(f);
    gravarJSON(FILA_KEY, f);
  }, []);

  // Dados exibidos = último estado do servidor + alterações ainda na fila.
  const dados = useMemo(() => aplicar(servidor, pendentes), [servidor, pendentes]);
  const dadosRef = useRef(dados);
  useEffect(() => {
    dadosRef.current = dados;
  }, [dados]);

  const clientesPorId = useMemo(() => new Map(dados.clientes.map((c) => [c.id, c])), [dados.clientes]);

  // Canceladas (na fila offline) saem de todas as telas; as já enviadas nem são carregadas.
  const locacoes = useMemo(() => dados.locacoes.filter((l) => l.status !== "cancelada"), [dados.locacoes]);
  const canceladas = useMemo(() => new Set(dados.locacoes.filter((l) => l.status === "cancelada").map((l) => l.id)), [dados.locacoes]);

  const materiaisPorLocacao = useMemo(() => {
    const m = new Map<string, MaterialLocacao[]>();
    for (const x of dados.locacao_materiais) m.set(x.locacao_id, [...(m.get(x.locacao_id) ?? []), x]);
    for (const l of m.values()) l.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return m;
  }, [dados.locacao_materiais]);

  // Caixa + locação atual, no formato que as telas usam.
  const caixas = useMemo<Caixa[]>(() => {
    const locPorId = new Map(dados.locacoes.map((l) => [l.id, l]));
    return dados.caixas.map((c) => {
      const l = c.locacao_id ? (locPorId.get(c.locacao_id) ?? null) : null;
      return {
        ...c,
        locacao: l,
        materiais: (l && materiaisPorLocacao.get(l.id)) || [],
        cliente: l ? (l.cliente_id && clientesPorId.get(l.cliente_id)?.nome) || l.cliente || null : null,
        cliente_id: l?.cliente_id ?? null,
        endereco: l?.endereco ?? null,
        entrega: l?.entrega ?? null,
        prazo: l?.prazo ?? null,
        valor: l?.valor ?? null,
        gps_lat: l?.gps_lat ?? null,
        gps_lng: l?.gps_lng ?? null,
        gps_precisao: l?.gps_precisao ?? null,
        gps_em: l?.gps_em ?? null,
      };
    });
  }, [dados.caixas, dados.locacoes, clientesPorId, materiaisPorLocacao]);

  const carregar = useCallback(async () => {
    const db = supabase();
    const [c, l, r, cl, p, h, mt, lm] = await Promise.all([
      db.from("caixas").select(CAMPOS_CAIXA).order("codigo"),
      db.from("locacoes").select("*").eq("aberta", true),
      db.from("recebimentos").select("*, locacoes!inner(aberta)").eq("locacoes.aberta", true),
      db.from("clientes").select("id,nome,documento,telefone,email").order("nome"),
      db.from("pagamentos").select("*").order("cliente"),
      db.from("historico").select("*").order("em", { ascending: false }).limit(300),
      db.from("materiais").select("id,nome,unidade,preco,ativo").order("nome"),
      db.from("locacao_materiais").select("*, locacoes!inner(aberta)").eq("locacoes.aberta", true),
    ]);
    const erro = c.error || l.error || r.error || cl.error || p.error || h.error || mt.error || lm.error;
    if (erro) {
      if (erroDeRede(erro.message)) throw new ErroRede(erro.message);
      if (/does not exist|schema cache|could not find/i.test(erro.message))
        throw new Error("O banco ainda não foi atualizado para esta versão do app (rode as migrações até a 010).");
      throw new Error(erro.message);
    }
    const novo: Dados = {
      caixas: (c.data as CaixaRow[]).sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })),
      locacoes: (l.data as Locacao[]).map(numerosValor),
      recebimentos: (r.data as (Recebimento & { locacoes?: unknown })[]).map((x) => ({
        id: x.id,
        locacao_id: x.locacao_id,
        data: x.data,
        valor: Number(x.valor),
        forma: x.forma,
        obs: x.obs,
      })),
      clientes: cl.data as Cliente[],
      pagamentos: p.data as Pagamento[],
      materiais: (mt.data as Material[]).map((m) => ({ ...m, preco: Number(m.preco) })),
      locacao_materiais: (lm.data as MaterialLocacao[]).map(numerosMaterial),
    };
    const agora = new Date().toISOString();
    setServidor(novo);
    setHistorico(h.data as Historico[]);
    setUltimaAtualizacao(agora);
    setOnline(true);
    const cache = lerJSON<Record<string, unknown>>(CACHE_KEY, {});
    gravarJSON(CACHE_KEY, { ...cache, ...novo, historico: h.data, ultimaAtualizacao: agora });
  }, []);

  const executarSync = useCallback(async () => {
    setSincronizando(true);
    let recusa = "";
    try {
      const { data } = await supabase().auth.getSession();
      if (!data.session) {
        setErroSync(navigator.onLine ? "Entre novamente para sincronizar." : "Sem conexão. As alterações ficam salvas no celular.");
        if (!navigator.onLine) setOnline(false);
        return;
      }
      while (filaRef.current.length) {
        const primeira = filaRef.current[0];
        // Tira só a que terminou: durante o envio, a fila pode ter recebido outra alteração ou sido descartada.
        const tirar = () => setFila(filaRef.current.filter((x) => x.uid !== primeira.uid));
        try {
          await enviar(primeira);
        } catch (e) {
          if (e instanceof ErroRede) throw e;
          // Rejeitada pelo servidor: sai da fila para não travar as demais.
          tirar();
          recusa = `Alteração recusada: ${(e as Error).message}`;
          recusadasRef.current.set(primeira.uid, (e as Error).message);
          aviso(recusa);
          continue;
        }
        tirar();
      }
      await carregar();
      setErroSync(recusa);
    } catch (e) {
      if (e instanceof ErroRede) {
        setOnline(false);
        setErroSync("Sem conexão. As alterações ficam salvas no celular.");
      } else setErroSync((e as Error).message);
    } finally {
      setSincronizando(false);
    }
  }, [carregar, setFila, aviso]);

  /** Uma sincronização por vez: quem chama durante uma delas espera a mesma terminar. */
  const sincronizar = useCallback(() => {
    syncRef.current ??= executarSync().finally(() => {
      syncRef.current = null;
    });
    return syncRef.current;
  }, [executarSync]);

  const carregarPerfil = useCallback(async (s: Session) => {
    const { data, error } = await supabase().from("perfis").select("*").eq("user_id", s.user.id).maybeSingle();
    const cache = lerJSON<{ perfil?: Perfil }>(CACHE_KEY, {});
    // Se a leitura falhar, mantém o perfil já conhecido em vez de rebaixar a conta.
    if (error && cache.perfil?.user_id === s.user.id) return;
    const p: Perfil = !error && data ? (data as Perfil) : { user_id: s.user.id, nome: s.user.email?.split("@")[0] ?? "Usuário", papel: "operador" };
    setPerfil(p);
    gravarJSON(CACHE_KEY, { ...cache, perfil: p });
  }, []);

  /**
   * Encerra a sessão do dia neste aparelho: tenta enviar o que estiver pendente, sai só deste
   * aparelho (scope "local") e apaga os dados locais. A fila offline é mantida e vai no próximo login.
   */
  const expirarSessao = useCallback(async () => {
    localStorage.setItem(SESSAO_EXPIRADA_KEY, "1");
    localStorage.removeItem(LOGIN_KEY);
    if (navigator.onLine && filaRef.current.length) await sincronizar().catch(() => {});
    await supabase()
      .auth.signOut({ scope: "local" })
      .catch(() => {});
    localStorage.removeItem(CACHE_KEY);
    setServidor(VAZIO);
    setHistorico([]);
    setSession(null);
    setPerfil(null);
  }, [sincronizar]);

  // Inicialização: usa o cache local primeiro (abre sem internet) e depois busca o servidor.
  useEffect(() => {
    const cache = lerJSON<Partial<Dados> & { historico?: Historico[]; perfil?: Perfil; ultimaAtualizacao?: string }>(CACHE_KEY, {});
    if (cache.caixas) {
      // Hidrata a partir do localStorage (só existe no navegador, por isso fica no efeito).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setServidor({
        caixas: cache.caixas,
        locacoes: cache.locacoes ?? [],
        recebimentos: cache.recebimentos ?? [],
        clientes: cache.clientes ?? [],
        pagamentos: cache.pagamentos ?? [],
        materiais: cache.materiais ?? [],
        locacao_materiais: cache.locacao_materiais ?? [],
      });
      setHistorico(cache.historico ?? []);
      setUltimaAtualizacao(cache.ultimaAtualizacao ?? null);
    }
    setFila(lerJSON<Operacao[]>(FILA_KEY, []));

    const auth = supabase().auth;
    let ativo = true;
    auth.getSession().then(async ({ data }) => {
      if (!ativo) return;
      if ((data.session || cache.perfil) && sessaoVencida()) {
        await expirarSessao();
        setPronto(true);
        return;
      }
      setSession(data.session);
      if (data.session) {
        if (cache.perfil) setPerfil(cache.perfil);
        carregarPerfil(data.session).catch(() => {});
        await sincronizar();
      } else if (cache.perfil && !navigator.onLine) {
        // Sem internet e com token vencido: libera os dados locais no modo offline.
        setPerfil(cache.perfil);
        setOnline(false);
      }
      setPronto(true);
    });
    const { data: sub } = auth.onAuthStateChange((evento, s) => {
      if (evento === "SIGNED_OUT") {
        setSession(null);
        setPerfil(null);
      } else if (s) setSession(s);
    });
    return () => {
      ativo = false;
      sub.subscription.unsubscribe();
    };
  }, [carregarPerfil, setFila, sincronizar, expirarSessao]);

  // Login diário: às 23:59 (e ao voltar para o app) encerra a sessão do dia.
  useEffect(() => {
    if (!session && !perfil) return;
    const checar = () => {
      if (sessaoVencida()) expirarSessao();
    };
    const id = setInterval(checar, 30_000);
    const visivel = () => document.visibilityState === "visible" && checar();
    document.addEventListener("visibilitychange", visivel);
    window.addEventListener("focus", checar);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", visivel);
      window.removeEventListener("focus", checar);
    };
  }, [session, perfil, expirarSessao]);

  // Tempo real + reconexão
  useEffect(() => {
    if (!session) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const agendar = () => {
      clearTimeout(timer);
      timer = setTimeout(() => sincronizar(), 600);
    };
    let canal = supabase().channel("paraiso-dados");
    for (const t of ["caixas", "locacoes", "recebimentos", "clientes", "pagamentos", "historico", "materiais", "locacao_materiais"])
      canal = canal.on("postgres_changes", { event: "*", schema: "public", table: t }, agendar);
    canal.subscribe();
    const voltou = () => {
      setOnline(true);
      sincronizar();
    };
    const caiu = () => setOnline(false);
    const visivel = () => document.visibilityState === "visible" && sincronizar();
    window.addEventListener("online", voltou);
    window.addEventListener("offline", caiu);
    document.addEventListener("visibilitychange", visivel);
    return () => {
      clearTimeout(timer);
      supabase().removeChannel(canal);
      window.removeEventListener("online", voltou);
      window.removeEventListener("offline", caiu);
      document.removeEventListener("visibilitychange", visivel);
    };
  }, [session, sincronizar]);

  /** Registra operações (otimista) e tenta enviar na hora. */
  const executar = useCallback(
    async (ops: Operacao[]) => {
      setFila([...filaRef.current, ...ops]);
      if (navigator.onLine) {
        // Se já havia uma sincronização em curso, ela pode ter passado do envio da fila: espera e envia.
        await syncRef.current;
        await sincronizar();
      } else setOnline(false);
    },
    [setFila, sincronizar],
  );

  /** Executa uma operação e falha se o servidor recusar; devolve false se ela ficou na fila para enviar depois. */
  const executarOuFalhar = useCallback(
    async (o: Operacao) => {
      await executar([o]);
      const recusa = recusadasRef.current.get(o.uid);
      if (recusa) throw new Error(recusa);
      return !filaRef.current.some((x) => x.uid === o.uid);
    },
    [executar],
  );

  // ---------- Caixas ----------
  const criarCaixa = useCallback((codigo: string) => executar([op("caixas", "insert", uid(), { codigo, situacao: "DISPONÍVEL", obs: null })]), [executar]);
  const editarCaixa: Store["editarCaixa"] = useCallback((id, campos) => executar([op("caixas", "update", id, { ...campos })]), [executar]);
  const excluirCaixa = useCallback((id: string) => executar([op("caixas", "delete", id)]), [executar]);

  // ---------- Locações ----------
  const novaLocacao: Store["novaLocacao"] = useCallback(
    async (args) => {
      await executarOuFalhar({ uid: uid(), tipo: "rpc", rpc: "nova_locacao", args: { ...args, id: uid() }, em: new Date().toISOString() });
    },
    [executarOuFalhar],
  );

  const editarLocacao: Store["editarLocacao"] = useCallback(
    async (locacaoId, campos, opcoes = {}) => {
      const args: EditarLocacaoArgs = { ...campos, locacao_id: locacaoId, situacao: opcoes.situacao, pagamento: opcoes.pagamento && { id: uid(), ...opcoes.pagamento } };
      await executarOuFalhar({ uid: uid(), tipo: "rpc", rpc: "editar_locacao", args, em: new Date().toISOString() });
    },
    [executarOuFalhar],
  );

  const recolher = useCallback(
    (caixaId: string) => executar([{ uid: uid(), tipo: "rpc", rpc: "recolher_caixa", args: { caixa_id: caixaId, em: new Date().toISOString() }, em: new Date().toISOString() }]),
    [executar],
  );

  const trocarCaixa: Store["trocarCaixa"] = useCallback(
    async (args) => {
      const d = dadosRef.current;
      const l = d.locacoes.find((x) => x.id === args.locacao_id);
      const atual = d.caixas.find((c) => c.locacao_id === args.locacao_id);
      const nova = d.caixas.find((c) => c.id === args.nova_caixa_id);
      if (!l || l.status !== "ativa" || !atual || !podeTrocar(atual)) throw new Error("Só a locação atual da caixa pode ser trocada. Esta já foi recolhida, trocada ou cancelada.");
      if (!nova) throw new Error("Escolha a caixa que vai ficar com o cliente.");
      if (nova.id !== atual.id && !estaDisponivel(nova)) throw new Error(`A ${nova.codigo} não está mais disponível. Escolha outra caixa.`);
      return executarOuFalhar({ uid: uid(), tipo: "rpc", rpc: "trocar_caixa", args: { ...args, id: uid() }, em: new Date().toISOString() });
    },
    [executarOuFalhar],
  );

  const cancelarLocacao: Store["cancelarLocacao"] = useCallback(
    async (args, anterior) => {
      const d = dadosRef.current;
      const l = d.locacoes.find((x) => x.id === args.locacao_id);
      if (!l || l.status !== "ativa" || !d.caixas.some((c) => c.locacao_id === l.id))
        throw new Error("Só a locação atual da caixa pode ser cancelada. Esta já foi recolhida ou cancelada.");
      if (d.recebimentos.some((r) => r.locacao_id === l.id)) throw new Error("Esta locação tem pagamento registrado. Remova o pagamento antes de cancelar o lançamento.");
      if (args.destino === "reabrir" && (!anterior || anterior.id !== l.anterior_id)) throw new Error("Não foi possível carregar a locação anterior.");
      const em = new Date().toISOString();
      await executarOuFalhar({ uid: uid(), tipo: "rpc", rpc: "cancelar_locacao", args: { ...args, em }, em, ...(args.destino === "reabrir" ? { anterior } : {}) });
    },
    [executarOuFalhar],
  );

  // ---------- Financeiro ----------
  const registrarRecebimento: Store["registrarRecebimento"] = useCallback(
    (locacaoId, r, valorLocacao) => {
      const ops: Operacao[] = [];
      if (valorLocacao != null) ops.push(op("locacoes", "update", locacaoId, { valor: valorLocacao }));
      ops.push(op("recebimentos", "insert", uid(), { ...r, locacao_id: locacaoId }));
      return executar(ops);
    },
    [executar],
  );
  const excluirRecebimento = useCallback((id: string) => executar([op("recebimentos", "delete", id)]), [executar]);

  // ---------- Clientes ----------
  const salvarCliente: Store["salvarCliente"] = useCallback(
    async (id, campos) => {
      const novoId = id ?? uid();
      await executar([op("clientes", id ? "update" : "insert", novoId, { ...campos })]);
      return novoId;
    },
    [executar],
  );
  const excluirCliente = useCallback((id: string) => executar([op("clientes", "delete", id)]), [executar]);

  // ---------- Materiais ----------
  const salvarMaterial: Store["salvarMaterial"] = useCallback(
    async (id, campos) => {
      await executarOuFalhar(op("materiais", id ? "update" : "insert", id ?? uid(), id ? { ...campos } : { ...campos, ativo: true }));
    },
    [executarOuFalhar],
  );
  const ativarMaterial: Store["ativarMaterial"] = useCallback(
    async (id, ativo) => {
      await executarOuFalhar(op("materiais", "update", id, { ativo }));
    },
    [executarOuFalhar],
  );

  // ---------- Registros antigos da planilha ----------
  const salvarPagamento: Store["salvarPagamento"] = useCallback(
    (id, campos) => executar([id ? op("pagamentos", "update", id, { ...campos }) : op("pagamentos", "insert", uid(), { ...campos })]),
    [executar],
  );
  const excluirPagamento = useCallback((id: string) => executar([op("pagamentos", "delete", id)]), [executar]);

  const entrar = useCallback(
    async (email: string, senha: string) => {
      const { data, error } = await supabase().auth.signInWithPassword({ email: email.trim(), password: senha });
      if (error) throw new Error(/invalid/i.test(error.message) ? "E-mail ou senha incorretos." : error.message);
      localStorage.setItem(LOGIN_KEY, new Date().toISOString());
      localStorage.removeItem(SESSAO_EXPIRADA_KEY);
      setSession(data.session);
      await carregarPerfil(data.session);
      await sincronizar();
    },
    [carregarPerfil, sincronizar],
  );

  const sair = useCallback(async () => {
    if (filaRef.current.length) throw new Error("Envie ou descarte as alterações pendentes antes de sair (toque no indicador do topo).");
    await supabase().auth.signOut();
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem(LOGIN_KEY);
    setServidor(VAZIO);
    setHistorico([]);
    setSession(null);
    setPerfil(null);
  }, []);

  const descartarPendentes = useCallback(async () => {
    setFila([]);
    setErroSync("");
    await sincronizar();
  }, [setFila, sincronizar]);

  const recarregarPerfil = useCallback(async () => {
    const { data } = await supabase().auth.getSession();
    if (data.session) await carregarPerfil(data.session);
  }, [carregarPerfil]);

  const valor: Store = {
    caixas,
    locacoes,
    canceladas,
    recebimentos: dados.recebimentos,
    clientes: dados.clientes,
    clientesPorId,
    pagamentos: dados.pagamentos,
    materiais: dados.materiais,
    materiaisPorLocacao,
    pronto,
    session,
    perfil,
    modoOffline: !session && !!perfil,
    historico,
    online,
    pendentes,
    sincronizando,
    erroSync,
    ultimaAtualizacao,
    entrar,
    sair,
    recarregar: sincronizar,
    sincronizar,
    criarCaixa,
    editarCaixa,
    excluirCaixa,
    novaLocacao,
    editarLocacao,
    recolher,
    trocarCaixa,
    cancelarLocacao,
    registrarRecebimento,
    excluirRecebimento,
    salvarCliente,
    excluirCliente,
    salvarMaterial,
    ativarMaterial,
    salvarPagamento,
    excluirPagamento,
    descartarPendentes,
    recarregarPerfil,
  };

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

// ---------------------------------------------------------------------
// Consultas sob demanda (relatórios e recebimentos do período)
// ---------------------------------------------------------------------
const COM_RECEBIMENTOS = "*, recebimentos(id, locacao_id, data, valor, forma, obs), locacao_materiais(id, locacao_id, material_id, nome, unidade, quantidade, preco, total)";

function numerosValor<T extends Locacao>(l: T): T {
  const n = (v: number | null | undefined) => (v == null ? null : Number(v));
  return { ...l, valor: n(l.valor), valor_caixa: n(l.valor_caixa), valor_materiais: Number(l.valor_materiais ?? 0) };
}

const numerosMaterial = ({ id, locacao_id, material_id, nome, unidade, quantidade, preco, total }: MaterialLocacao): MaterialLocacao => ({
  id,
  locacao_id,
  material_id,
  nome,
  unidade,
  quantidade: Number(quantidade),
  preco: Number(preco),
  total: Number(total),
});

const numerosLocacao = (l: LocacaoComRecebimentos): LocacaoComRecebimentos => ({
  ...numerosValor(l),
  locacao_materiais: (l.locacao_materiais ?? []).map(numerosMaterial),
  recebimentos: (l.recebimentos ?? []).map((r) => ({ ...r, valor: Number(r.valor) })),
});

/** Uma locação pelo id, mesmo encerrada e quitada (que o app não mantém carregada). */
export async function buscarLocacao(id: string): Promise<LocacaoComRecebimentos | null> {
  const { data, error } = await supabase().from("locacoes").select(COM_RECEBIMENTOS).eq("id", id).maybeSingle();
  if (error) throw new Error(erroDeRede(error.message) ? "Sem conexão para buscar a locação anterior." : error.message);
  return data ? numerosLocacao(data as LocacaoComRecebimentos) : null;
}

/** Locações com entrega no período (ou todas, inclusive as canceladas), com os recebimentos de cada uma. */
export async function buscarLocacoes(de?: string, ate?: string): Promise<LocacaoComRecebimentos[]> {
  const todas: LocacaoComRecebimentos[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    let q = supabase()
      .from("locacoes")
      .select(COM_RECEBIMENTOS)
      .order("entrega", { ascending: false })
      .order("id")
      .range(inicio, inicio + 999);
    if (de) q = q.gte("entrega", de);
    if (ate) q = q.lte("entrega", ate);
    const { data, error } = await q;
    if (error) throw new Error(erroDeRede(error.message) ? "Sem conexão para buscar o período." : error.message);
    const lote = (data as LocacaoComRecebimentos[]).map(numerosLocacao);
    todas.push(...lote);
    if (lote.length < 1000 || todas.length >= 20000) break;
  }
  return todas;
}

export type RecebimentoComLocacao = Recebimento & { locacoes: Pick<Locacao, "caixa_codigo" | "cliente" | "cliente_id" | "entrega" | "tipo"> | null };

/** Recebimentos com data de pagamento no período. */
export async function buscarRecebimentos(de: string, ate: string): Promise<RecebimentoComLocacao[]> {
  const { data, error } = await supabase()
    .from("recebimentos")
    .select("*, locacoes(caixa_codigo, cliente, cliente_id, entrega, tipo)")
    .gte("data", de)
    .lte("data", ate)
    .order("data", { ascending: false })
    .limit(2000);
  if (error) throw new Error(erroDeRede(error.message) ? "Sem conexão para buscar os recebimentos." : error.message);
  return (data as RecebimentoComLocacao[]).map((r) => ({ ...r, valor: Number(r.valor) }));
}
