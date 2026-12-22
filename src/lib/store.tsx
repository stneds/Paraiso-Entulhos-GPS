"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { Caixa, Historico, Locacao, Operacao, Pagamento, Perfil, Tabela } from "./types";
import { ehLocacao, uid } from "./utils";

const CACHE_KEY = "paraiso-cache-v1";
const FILA_KEY = "paraiso-fila-v1";

interface Dados {
  caixas: Caixa[];
  locacoes: Locacao[];
  pagamentos: Pagamento[];
}
const VAZIO: Dados = { caixas: [], locacoes: [], pagamentos: [] };

type CaixaCampos = Omit<Caixa, "id" | "atualizado_em" | "recolhida_em">;
type PagamentoCampos = Omit<Pagamento, "id">;

interface Store extends Dados {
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
  salvarCaixa(id: string | null, campos: CaixaCampos, opcoes?: { arquivarAnterior?: boolean }): Promise<void>;
  recolher(id: string): Promise<void>;
  excluirCaixa(id: string): Promise<void>;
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

/** Aplica operações sobre uma cópia dos dados (usado na edição otimista e na fila offline). */
function aplicar(dados: Dados, ops: Operacao[]): Dados {
  const next: Dados = { caixas: [...dados.caixas], locacoes: [...dados.locacoes], pagamentos: [...dados.pagamentos] };
  for (const op of ops) {
    const lista = next[op.tabela] as unknown as Record<string, unknown>[];
    const i = lista.findIndex((x) => x.id === op.id);
    if (op.tipo === "delete") {
      if (i >= 0) lista.splice(i, 1);
    } else if (op.tipo === "insert") {
      const row = { id: op.id, ...op.valores };
      if (i >= 0) lista[i] = row;
      else lista.push(row);
    } else if (i >= 0) {
      lista[i] = { ...lista[i], ...op.valores };
    }
  }
  next.caixas.sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
  return next;
}

function erroDeRede(msg: string) {
  return (typeof navigator !== "undefined" && !navigator.onLine) || /fetch|network|timeout|conex/i.test(msg);
}

function mensagemErro(msg: string): string {
  if (/caixas_codigo_unico|duplicate key/i.test(msg)) return "Já existe uma caixa com essa identificação.";
  if (/prazo_apos_entrega/i.test(msg)) return "O prazo não pode ser anterior à entrega.";
  if (/row-level security|permission/i.test(msg)) return "Sua conta não tem permissão para esta ação.";
  return msg;
}

class ErroRede extends Error {}

async function enviar(op: Operacao) {
  const db = supabase().from(op.tabela);
  const { error } =
    op.tipo === "delete"
      ? await db.delete().eq("id", op.id)
      : op.tipo === "insert"
        ? await db.upsert({ id: op.id, ...op.valores })
        : await db.update(op.valores!).eq("id", op.id);
  if (error) {
    if (erroDeRede(error.message)) throw new ErroRede(error.message);
    throw new Error(mensagemErro(error.message));
  }
}

const op = (tabela: Tabela, tipo: Operacao["tipo"], id: string, valores?: Record<string, unknown>): Operacao => ({
  uid: uid(),
  tabela,
  tipo,
  id,
  valores,
  em: new Date().toISOString(),
});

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

  const carregar = useCallback(async () => {
    const db = supabase();
    const [c, l, p, h] = await Promise.all([
      db.from("caixas").select("*").order("codigo"),
      db.from("locacoes").select("*").order("encerrada_em", { ascending: false }),
      db.from("pagamentos").select("*").order("cliente"),
      db.from("historico").select("*").order("em", { ascending: false }).limit(300),
    ]);
    const erro = c.error || l.error || p.error || h.error;
    if (erro) {
      if (erroDeRede(erro.message)) throw new ErroRede(erro.message);
      if (/does not exist|schema cache/i.test(erro.message))
        throw new Error("As tabelas ainda não existem no Supabase. Rode supabase/schema.sql no SQL Editor.");
      throw new Error(erro.message);
    }
    const novo: Dados = {
      caixas: (c.data as Caixa[]).sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })),
      locacoes: l.data as Locacao[],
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
          setErroSync(`Alteração recusada (${primeira.tabela}): ${(e as Error).message}`);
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

  // Inicialização: usa o cache local primeiro (abre sem internet) e depois busca o servidor.
  useEffect(() => {
    const cache = lerJSON<Partial<Dados> & { historico?: Historico[]; perfil?: Perfil; ultimaAtualizacao?: string }>(CACHE_KEY, {});
    if (cache.caixas) {
      // Hidrata a partir do localStorage (só existe no navegador, por isso fica no efeito).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setServidor({ caixas: cache.caixas, locacoes: cache.locacoes ?? [], pagamentos: cache.pagamentos ?? [] });
      setHistorico(cache.historico ?? []);
      setUltimaAtualizacao(cache.ultimaAtualizacao ?? null);
    }
    setFila(lerJSON<Operacao[]>(FILA_KEY, []));

    const auth = supabase().auth;
    let ativo = true;
    auth.getSession().then(async ({ data }) => {
      if (!ativo) return;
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
  }, [carregarPerfil, setFila, sincronizar]);

  // Tempo real + reconexão
  useEffect(() => {
    if (!session) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const agendar = () => {
      clearTimeout(timer);
      timer = setTimeout(() => sincronizar(), 600);
    };
    const canal = supabase()
      .channel("paraiso-dados")
      .on("postgres_changes", { event: "*", schema: "public", table: "caixas" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "locacoes" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "pagamentos" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "historico" }, agendar)
      .subscribe();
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

  const salvarCaixa: Store["salvarCaixa"] = useCallback(
    async (id, campos, opcoes = {}) => {
      const ops: Operacao[] = [];
      const agora = new Date().toISOString();
      const anterior = id ? dados.caixas.find((c) => c.id === id) : undefined;
      if (opcoes.arquivarAnterior && ehLocacao(anterior)) {
        ops.push(
          op("locacoes", "insert", uid(), {
            caixa_id: anterior.id,
            caixa_codigo: anterior.codigo,
            cliente: anterior.cliente,
            endereco: anterior.endereco,
            entrega: anterior.entrega,
            prazo: anterior.prazo,
            data_pagamento: anterior.data_pagamento,
            valor: anterior.valor,
            obs: anterior.obs,
            gps_lat: anterior.gps_lat,
            gps_lng: anterior.gps_lng,
            gps_precisao: anterior.gps_precisao,
            gps_em: anterior.gps_em,
            // Se ainda estava na rua, o recolhimento acontece agora (fluxo "recolher e nova locação").
            recolhida_em: anterior.recolhida_em ?? agora,
            encerrada_em: agora,
          }),
        );
      }
      // Data do recolhimento acompanha a situação da caixa.
      const recolhida_em =
        campos.situacao === "RECOLHIDA" ? (anterior?.situacao === "RECOLHIDA" ? (anterior.recolhida_em ?? null) : agora) : null;
      const valores = { ...campos, recolhida_em };
      ops.push(id ? op("caixas", "update", id, valores) : op("caixas", "insert", uid(), valores));
      await executar(ops);
    },
    [dados.caixas, executar],
  );

  const recolher = useCallback(
    (id: string) => executar([op("caixas", "update", id, { situacao: "RECOLHIDA", recolhida_em: new Date().toISOString() })]),
    [executar],
  );
  const excluirCaixa = useCallback((id: string) => executar([op("caixas", "delete", id)]), [executar]);
  const salvarPagamento: Store["salvarPagamento"] = useCallback(
    (id, campos) => executar([id ? op("pagamentos", "update", id, { ...campos }) : op("pagamentos", "insert", uid(), { ...campos })]),
    [executar],
  );
  const excluirPagamento = useCallback((id: string) => executar([op("pagamentos", "delete", id)]), [executar]);

  const entrar = useCallback(
    async (email: string, senha: string) => {
      const { data, error } = await supabase().auth.signInWithPassword({ email: email.trim(), password: senha });
      if (error) throw new Error(/invalid/i.test(error.message) ? "E-mail ou senha incorretos." : error.message);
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
    ...dados,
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
    salvarCaixa,
    recolher,
    excluirCaixa,
    salvarPagamento,
    excluirPagamento,
    descartarPendentes,
    recarregarPerfil,
  };

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
