"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { Caixa, CaixaRow, Cliente, FormaPagamento, Historico, Locacao, NovaLocacaoArgs, Operacao, Pagamento, Perfil, Recebimento, Situacao, Tabela } from "@/lib/types";
import { uid } from "@/lib/utils";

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
}
const VAZIO: Dados = { caixas: [], locacoes: [], recebimentos: [], clientes: [], pagamentos: [] };

export type CamposCliente = Omit<Cliente, "id">;
export type CamposLocacao = Pick<Locacao, "cliente_id" | "endereco" | "entrega" | "prazo" | "valor" | "obs" | "gps_lat" | "gps_lng" | "gps_precisao" | "gps_em">;
export interface NovoRecebimento {
  data: string;
  valor: number;
  forma: FormaPagamento;
  obs?: string | null;
}
type PagamentoCampos = Omit<Pagamento, "id">;

interface Store {
  caixas: Caixa[];
  locacoes: Locacao[];
  recebimentos: Recebimento[];
  clientes: Cliente[];
  clientesPorId: Map<string, Cliente>;
  pagamentos: Pagamento[];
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
  registrarRecebimento(locacaoId: string, r: NovoRecebimento, valorLocacao?: number): Promise<void>;
  excluirRecebimento(id: string): Promise<void>;
  salvarCliente(id: string | null, campos: CamposCliente): Promise<string>;
  excluirCliente(id: string): Promise<void>;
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

/** Traduz uma operação em transação para as mudanças equivalentes nas tabelas (para a tela responder na hora). */
function expandir(o: Operacao, d: Dados): OpTabela[] {
  if (o.tipo !== "rpc") return [o];
  const caixa = d.caixas.find((c) => c.id === o.args.caixa_id);
  if (!caixa) return [];
  if (o.rpc === "recolher_caixa") {
    const ops: OpTabela[] = [op("caixas", "update", caixa.id, { situacao: "DISPONÍVEL", locacao_id: null, obs: null })];
    if (caixa.locacao_id) ops.unshift(op("locacoes", "update", caixa.locacao_id, { status: "encerrada", recolhida_em: o.args.em, encerrada_em: o.args.em }));
    return ops;
  }
  const a = o.args;
  const ops: OpTabela[] = [];
  if (caixa.locacao_id && a.recolher_anterior)
    ops.push(op("locacoes", "update", caixa.locacao_id, { status: "encerrada", recolhida_em: a.recolhida_em ?? o.em, encerrada_em: o.em }));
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
      valor: a.valor,
      obs: a.obs,
      gps_lat: a.gps_lat,
      gps_lng: a.gps_lng,
      gps_precisao: a.gps_precisao,
      gps_em: a.gps_em,
      status: "ativa",
      recolhida_em: null,
      encerrada_em: null,
    }),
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
  };
  for (const o of ops) {
    for (const t of expandir(o, next)) {
      const lista = next[t.tabela] as unknown as Record<string, unknown>[];
      const i = lista.findIndex((x) => x.id === t.id);
      if (t.tipo === "delete") {
        if (i >= 0) lista.splice(i, 1);
        if (t.tabela === "locacoes") next.recebimentos = next.recebimentos.filter((r) => r.locacao_id !== t.id);
      } else if (t.tipo === "insert") {
        const row = { id: t.id, ...t.valores };
        if (i >= 0) lista[i] = row;
        else lista.push(row);
      } else if (i >= 0) {
        lista[i] = { ...lista[i], ...t.valores };
      }
    }
  }
  next.caixas.sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
  next.clientes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return next;
}

function erroDeRede(msg: string) {
  return (typeof navigator !== "undefined" && !navigator.onLine) || /fetch|network|timeout|conex/i.test(msg);
}

function mensagemErro(msg: string): string {
  if (/caixas_codigo|caixas.*duplicate|duplicate key.*codigo/i.test(msg)) return "Já existe uma caixa com essa identificação.";
  if (/clientes_nome_unico/i.test(msg)) return "Já existe um cliente com esse nome.";
  if (/duplicate key/i.test(msg)) return "Registro duplicado.";
  if (/prazo_apos_entrega/i.test(msg)) return "O prazo não pode ser anterior à entrega.";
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
    ({ error } =
      o.tipo === "delete"
        ? await db.delete().eq("id", o.id)
        : o.tipo === "insert"
          ? await db.upsert({ id: o.id, ...o.valores })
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
  const syncRef = useRef(false);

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

  // Caixa + locação atual, no formato que as telas usam.
  const caixas = useMemo<Caixa[]>(() => {
    const locPorId = new Map(dados.locacoes.map((l) => [l.id, l]));
    return dados.caixas.map((c) => {
      const l = c.locacao_id ? (locPorId.get(c.locacao_id) ?? null) : null;
      return {
        ...c,
        locacao: l,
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
  }, [dados.caixas, dados.locacoes, clientesPorId]);

  const carregar = useCallback(async () => {
    const db = supabase();
    const [c, l, r, cl, p, h] = await Promise.all([
      db.from("caixas").select(CAMPOS_CAIXA).order("codigo"),
      db.from("locacoes").select("*").eq("aberta", true),
      db.from("recebimentos").select("*, locacoes!inner(aberta)").eq("locacoes.aberta", true),
      db.from("clientes").select("id,nome,documento,telefone,email").order("nome"),
      db.from("pagamentos").select("*").order("cliente"),
      db.from("historico").select("*").order("em", { ascending: false }).limit(300),
    ]);
    const erro = c.error || l.error || r.error || cl.error || p.error || h.error;
    if (erro) {
      if (erroDeRede(erro.message)) throw new ErroRede(erro.message);
      if (/does not exist|schema cache/i.test(erro.message))
        throw new Error("O banco ainda não foi atualizado para esta versão do app (migração 006).");
      throw new Error(erro.message);
    }
    const novo: Dados = {
      caixas: (c.data as CaixaRow[]).sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })),
      locacoes: (l.data as Locacao[]).map((x) => ({ ...x, valor: x.valor == null ? null : Number(x.valor) })),
      recebimentos: (r.data as (Recebimento & { locacoes?: unknown })[]).map((x) => ({ id: x.id, locacao_id: x.locacao_id, data: x.data, valor: Number(x.valor), forma: x.forma, obs: x.obs })),
      clientes: cl.data as Cliente[],
      pagamentos: p.data as Pagamento[],
    };
    const agora = new Date().toISOString();
    setServidor(novo);
    setHistorico(h.data as Historico[]);
    setUltimaAtualizacao(agora);
    setOnline(true);
    const cache = lerJSON<Record<string, unknown>>(CACHE_KEY, {});
    gravarJSON(CACHE_KEY, { ...cache, ...novo, historico: h.data, ultimaAtualizacao: agora });
  }, []);

  const sincronizar = useCallback(async () => {
    if (syncRef.current) return;
    syncRef.current = true;
    setSincronizando(true);
    try {
      const { data } = await supabase().auth.getSession();
      if (!data.session) {
        setErroSync(navigator.onLine ? "Entre novamente para sincronizar." : "Sem conexão. As alterações ficam salvas no celular.");
        if (!navigator.onLine) setOnline(false);
        return;
      }
      while (filaRef.current.length) {
        const [primeira, ...resto] = filaRef.current;
        try {
          await enviar(primeira);
        } catch (e) {
          if (e instanceof ErroRede) throw e;
          // Rejeitada pelo servidor: sai da fila para não travar as demais.
          setFila(resto);
          setErroSync(`Alteração recusada: ${(e as Error).message}`);
          continue;
        }
        setFila(resto);
      }
      await carregar();
      setErroSync("");
    } catch (e) {
      if (e instanceof ErroRede) {
        setOnline(false);
        setErroSync("Sem conexão. As alterações ficam salvas no celular.");
      } else setErroSync((e as Error).message);
    } finally {
      syncRef.current = false;
      setSincronizando(false);
    }
  }, [carregar, setFila]);

  const carregarPerfil = useCallback(async (s: Session) => {
    const { data, error } = await supabase().from("perfis").select("*").eq("user_id", s.user.id).maybeSingle();
    const cache = lerJSON<{ perfil?: Perfil }>(CACHE_KEY, {});
    // Se a leitura falhar, mantém o perfil já conhecido em vez de rebaixar a conta.
    if (error && cache.perfil?.user_id === s.user.id) return;
    const p: Perfil =
      !error && data
        ? (data as Perfil)
        : { user_id: s.user.id, nome: s.user.email?.split("@")[0] ?? "Usuário", papel: "operador" };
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
    for (const t of ["caixas", "locacoes", "recebimentos", "clientes", "pagamentos", "historico"])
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
      if (navigator.onLine) await sincronizar();
      else setOnline(false);
    },
    [setFila, sincronizar],
  );

  // ---------- Caixas ----------
  const criarCaixa = useCallback((codigo: string) => executar([op("caixas", "insert", uid(), { codigo, situacao: "DISPONÍVEL", obs: null })]), [executar]);
  const editarCaixa: Store["editarCaixa"] = useCallback((id, campos) => executar([op("caixas", "update", id, { ...campos })]), [executar]);
  const excluirCaixa = useCallback((id: string) => executar([op("caixas", "delete", id)]), [executar]);

  // ---------- Locações ----------
  const novaLocacao: Store["novaLocacao"] = useCallback(
    (args) => executar([{ uid: uid(), tipo: "rpc", rpc: "nova_locacao", args: { ...args, id: uid() }, em: new Date().toISOString() }]),
    [executar],
  );

  const editarLocacao: Store["editarLocacao"] = useCallback(
    async (locacaoId, campos, opcoes = {}) => {
      const d = dadosRef.current;
      const l = d.locacoes.find((x) => x.id === locacaoId);
      const cliente = campos.cliente_id ? d.clientes.find((c) => c.id === campos.cliente_id) : undefined;
      const ops: Operacao[] = [op("locacoes", "update", locacaoId, { ...campos, ...(cliente ? { cliente: cliente.nome } : {}) })];
      const caixa = l?.caixa_id ? d.caixas.find((c) => c.id === l.caixa_id) : undefined;
      if (caixa && opcoes.situacao && caixa.situacao !== opcoes.situacao) ops.push(op("caixas", "update", caixa.id, { situacao: opcoes.situacao }));
      if (opcoes.pagamento) ops.push(op("recebimentos", "insert", uid(), { ...opcoes.pagamento, locacao_id: locacaoId }));
      await executar(ops);
    },
    [executar],
  );

  const recolher = useCallback(
    (caixaId: string) => executar([{ uid: uid(), tipo: "rpc", rpc: "recolher_caixa", args: { caixa_id: caixaId, em: new Date().toISOString() }, em: new Date().toISOString() }]),
    [executar],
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
    if (filaRef.current.length) throw new Error("Sincronize as alterações pendentes antes de sair.");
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
    locacoes: dados.locacoes,
    recebimentos: dados.recebimentos,
    clientes: dados.clientes,
    clientesPorId,
    pagamentos: dados.pagamentos,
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
    registrarRecebimento,
    excluirRecebimento,
    salvarCliente,
    excluirCliente,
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
export type LocacaoComRecebimentos = Locacao & { recebimentos: Recebimento[] };

/** Locações com entrega no período (ou todas), com os recebimentos de cada uma. */
export async function buscarLocacoes(de?: string, ate?: string): Promise<LocacaoComRecebimentos[]> {
  const todas: LocacaoComRecebimentos[] = [];
  for (let inicio = 0; ; inicio += 1000) {
    let q = supabase()
      .from("locacoes")
      .select("*, recebimentos(id, locacao_id, data, valor, forma, obs)")
      .order("entrega", { ascending: false })
      .order("id")
      .range(inicio, inicio + 999);
    if (de) q = q.gte("entrega", de);
    if (ate) q = q.lte("entrega", ate);
    const { data, error } = await q;
    if (error) throw new Error(erroDeRede(error.message) ? "Sem conexão para buscar o período." : error.message);
    const lote = (data as LocacaoComRecebimentos[]).map((l) => ({
      ...l,
      valor: l.valor == null ? null : Number(l.valor),
      recebimentos: (l.recebimentos ?? []).map((r) => ({ ...r, valor: Number(r.valor) })),
    }));
    todas.push(...lote);
    if (lote.length < 1000 || todas.length >= 20000) break;
  }
  return todas;
}

export type RecebimentoComLocacao = Recebimento & { locacoes: Pick<Locacao, "caixa_codigo" | "cliente" | "cliente_id" | "entrega"> | null };

/** Recebimentos com data de pagamento no período. */
export async function buscarRecebimentos(de: string, ate: string): Promise<RecebimentoComLocacao[]> {
  const { data, error } = await supabase()
    .from("recebimentos")
    .select("*, locacoes(caixa_codigo, cliente, cliente_id, entrega)")
    .gte("data", de)
    .lte("data", ate)
    .order("data", { ascending: false })
    .limit(2000);
  if (error) throw new Error(erroDeRede(error.message) ? "Sem conexão para buscar os recebimentos." : error.message);
  return (data as RecebimentoComLocacao[]).map((r) => ({ ...r, valor: Number(r.valor) }));
}
