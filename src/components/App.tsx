"use client";

import { useEffect, useState } from "react";
import { StoreProvider, useStore } from "@/lib/store";
import { UIProvider, useUI, useTravarRolagem, btn, campo } from "./ui";
import { Dashboard } from "./Dashboard";
import { CaixasPage } from "./CaixasPage";
import { MapaCaixas } from "./MapaCaixas";
import { FinanceiroPage } from "./FinanceiroPage";
import { RelatoriosPage } from "./RelatoriosPage";
import { HistoricoPage } from "./HistoricoPage";
import { DadosPage } from "./DadosPage";
import { ConfiguracoesPage } from "./ConfiguracoesPage";
import { TrocarSenha } from "./TrocarSenha";
import { BuscarPage } from "./BuscarPage";
import { Logo, LogoComNome } from "./Logo";
import { CampoSenha } from "./CampoSenha";

export type Pagina = "inicio" | "buscar" | "caixas" | "mapa" | "recolher" | "financeiro" | "relatorios" | "historico" | "dados" | "clientes" | "usuarios";
export type Navegar = (p: Pagina, filtro?: string) => void;

const ITENS: { id: Pagina; rotulo: string; icone: string }[] = [
  { id: "inicio", rotulo: "Visão geral", icone: "◧" },
  { id: "buscar", rotulo: "Buscar", icone: "⌕" },
  { id: "caixas", rotulo: "Caixas", icone: "▦" },
  { id: "recolher", rotulo: "Recolher", icone: "⟲" },
  { id: "financeiro", rotulo: "Financeiro", icone: "$" },
  { id: "relatorios", rotulo: "Relatórios", icone: "▤" },
  { id: "historico", rotulo: "Histórico", icone: "◷" },
  { id: "dados", rotulo: "Dados e backup", icone: "⇩" },
];

type ItemGrupo = { id: Pagina; rotulo: string; icone: string; soAdmin?: boolean };

/** Módulos que abrem como lista suspensa no menu. */
const GRUPO_CAIXAS: ItemGrupo[] = [
  { id: "caixas", rotulo: "Controle de caixas", icone: "▤" },
  { id: "mapa", rotulo: "Mapa de caixas", icone: "⌖" },
];
const GRUPO_CONFIG: ItemGrupo[] = [
  { id: "clientes", rotulo: "Clientes", icone: "☺" },
  { id: "usuarios", rotulo: "Usuários", icone: "⚿", soAdmin: true },
];
const PAGINAS_CAIXAS = GRUPO_CAIXAS.map((c) => c.id);
const BARRA_INFERIOR: Pagina[] = ["inicio", "buscar", "caixas", "recolher"];

export default function App() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => { });
    }
  }, []);
  return (
    <UIProvider>
      <StoreProvider>
        <Raiz />
      </StoreProvider>
    </UIProvider>
  );
}

function Raiz() {
  const { pronto, session, perfil } = useStore();
  if (!pronto)
    return (
      <div className="grid min-h-dvh place-items-center bg-mata-900">
        <Logo className="size-24 animate-pulse" />
      </div>
    );
  if (!session && !perfil) return <Login />;
  if (session && perfil?.trocar_senha) return <TrocarSenha />;
  return <Sistema />;
}

// ---------------------------------------------------------------------
function Login() {
  const { entrar } = useStore();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      await entrar(email, senha);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-mata-900 px-5 pt-[max(3rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center pb-16">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo className="size-28" />
          <div className="mt-3 text-3xl font-extrabold tracking-wide text-[#f4efe3]">PARAÍSO</div>
          <div className="mt-1 text-sm font-bold tracking-[0.42em] text-ouro">ENTULHO</div>
        </div>
        <form onSubmit={enviar} className="space-y-4 rounded-3xl bg-white p-6 shadow-2xl">
          <h1 className="text-xl font-bold text-mata-900">Entrar</h1>
          <label className="block space-y-1.5 text-sm font-semibold text-mata-900">
            <span>E-mail</span>
            <input className={campo} type="email" required autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-1.5 text-sm font-semibold text-mata-900">
            <span>Senha</span>
            <CampoSenha required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          {erro && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
          <button className={`${btn.primario} w-full py-3`} disabled={enviando}>
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
function StatusSync() {
  const { online, pendentes, sincronizando, erroSync, sincronizar, modoOffline } = useStore();
  const cor = !online || modoOffline ? "bg-amber-400" : pendentes.length ? "bg-amber-400" : "bg-emerald-400";
  const texto = sincronizando
    ? "Sincronizando…"
    : !online || modoOffline
      ? `Offline${pendentes.length ? ` · ${pendentes.length} pendente(s)` : ""}`
      : pendentes.length
        ? `${pendentes.length} pendente(s)`
        : "Online";
  return (
    <button onClick={() => sincronizar()} title={erroSync || "Toque para sincronizar"} className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white">
      <span className={`size-2 rounded-full ${cor} ${sincronizando ? "animate-pulse" : ""}`} />
      {texto}
    </button>
  );
}

function Sistema() {
  const { perfil, erroSync, modoOffline } = useStore();
  const [pagina, setPagina] = useState<Pagina>("inicio");
  const [filtro, setFiltro] = useState("TODOS");
  const [mais, setMais] = useState(false);
  const { sair } = useStore();
  const { aviso, confirmar } = useUI();
  const admin = perfil?.papel === "admin";

  async function pedirSaida() {
    if (!(await confirmar(`Sair da conta de ${perfil?.nome}?`, { confirmar: "Sair" }))) return;
    try {
      await sair();
    } catch (e) {
      aviso((e as Error).message);
    }
  }

  const ir: Navegar = (p, f = "TODOS") => {
    setPagina(p);
    setFiltro(f);
    setMais(false);
    window.scrollTo(0, 0);
  };

  const conteudo = {
    inicio: <Dashboard ir={ir} />,
    buscar: <BuscarPage key={"b" + filtro} termoInicial={filtro === "TODOS" ? "" : filtro} />,
    caixas: <CaixasPage key={"c" + filtro} modo="caixas" filtroInicial={filtro} />,
    mapa: <MapaCaixas />,
    recolher: <CaixasPage key={"r" + filtro} modo="recolher" filtroInicial={filtro} />,
    financeiro: <FinanceiroPage key={"f" + filtro} filtroInicial={filtro} />,
    relatorios: <RelatoriosPage />,
    historico: <HistoricoPage />,
    dados: <DadosPage />,
    clientes: <ConfiguracoesPage secao="clientes" />,
    usuarios: <ConfiguracoesPage secao="usuarios" />,
  }[pagina];

  return (
    <div className="min-h-dvh lg:flex">
      {/* Barra lateral (computador) */}
      <aside className="nao-imprimir sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-mata-900 p-4 text-white lg:flex">
        <div className="mb-8 px-2 pt-2">
          <LogoComNome subtitulo="Gestão de locações" />
        </div>
        <nav className="space-y-1 overflow-y-auto">
          {ITENS.map((i) =>
            i.id === "caixas" ? (
              <Grupo key={i.id} rotulo="Caixas" icone={i.icone} itens={GRUPO_CAIXAS} pagina={pagina} ir={ir} admin={admin} escuro />
            ) : (
              <button
                key={i.id}
                onClick={() => ir(i.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${pagina === i.id ? "bg-white/15 text-white" : "text-mata-200 hover:bg-white/5"}`}
              >
                <span className="w-5 text-center text-base">{i.icone}</span>
                {i.rotulo}
              </button>
            ),
          )}
          <Grupo rotulo="Configurações" icone="⚙" itens={GRUPO_CONFIG} pagina={pagina} ir={ir} admin={admin} escuro />
        </nav>
        <div className="mt-auto space-y-3 px-2">
          <StatusSync />
          <div className="text-xs text-mata-200">
            {perfil?.nome} · {perfil?.papel === "admin" ? "Administrador" : "Operador"}
          </div>
          <button className="text-xs font-semibold text-red-200 hover:text-white" onClick={pedirSaida}>
            Sair
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topo (celular) */}
        <header className="nao-imprimir sticky top-0 z-30 flex items-center justify-between gap-3 bg-mata-900 px-4 pb-3 pt-[max(.75rem,env(safe-area-inset-top))] text-white lg:hidden">
          <LogoComNome compacto subtitulo={perfil?.nome} />
          <StatusSync />
        </header>

        {(modoOffline || erroSync) && (
          <div className="nao-imprimir bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
            {modoOffline ? "Modo offline: as alterações serão enviadas quando você entrar novamente com internet." : erroSync}
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:pb-10 lg:pt-8">
          {PAGINAS_CAIXAS.includes(pagina) && <AbasCaixas pagina={pagina} ir={ir} />}
          {conteudo}
        </main>
      </div>

      {/* Barra inferior (celular) */}
      <nav className="nao-imprimir fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-mata-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {BARRA_INFERIOR.map((id) => {
          const item = ITENS.find((i) => i.id === id)!;
          return (
            <BotaoBarra key={id} ativo={pagina === id || (id === "caixas" && PAGINAS_CAIXAS.includes(pagina))} icone={item.icone} rotulo={id === "inicio" ? "Início" : item.rotulo} onClick={() => ir(id)} />
          );
        })}
        <BotaoBarra ativo={!BARRA_INFERIOR.includes(pagina) && !PAGINAS_CAIXAS.includes(pagina)} icone="⋯" rotulo="Mais" onClick={() => setMais(true)} />
      </nav>

      {mais && <MenuMais pagina={pagina} ir={ir} admin={admin} fechar={() => setMais(false)} onSair={pedirSaida} />}
    </div>
  );
}

function BotaoBarra({ ativo, icone, rotulo, onClick }: { ativo: boolean; icone: string; rotulo: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${ativo ? "text-mata-700" : "text-stone-400"}`}>
      <span className={`grid h-7 w-12 place-items-center rounded-full text-lg leading-none ${ativo ? "bg-mata-100" : ""}`}>{icone}</span>
      {rotulo}
    </button>
  );
}

/** Abas Controle / Mapa no topo do módulo Caixas (no celular não há barra lateral). */
function AbasCaixas({ pagina, ir }: { pagina: Pagina; ir: Navegar }) {
  return (
    <div className="nao-imprimir mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-mata-100 lg:hidden">
      {GRUPO_CAIXAS.map((g) => (
        <button
          key={g.id}
          onClick={() => ir(g.id)}
          className={`rounded-xl py-2 text-sm font-semibold transition ${pagina === g.id ? "bg-mata-700 text-white" : "text-stone-600"}`}
        >
          {g.icone} {g.rotulo}
        </button>
      ))}
    </div>
  );
}

function Grupo({
  rotulo,
  icone,
  itens,
  pagina,
  ir,
  admin,
  escuro,
}: {
  rotulo: string;
  icone: string;
  itens: ItemGrupo[];
  pagina: Pagina;
  ir: Navegar;
  admin: boolean;
  escuro?: boolean;
}) {
  const dentro = itens.some((c) => c.id === pagina);
  const [aberto, setAberto] = useState(dentro);
  const visiveis = itens.filter((c) => !c.soAdmin || admin);
  const base = escuro
    ? "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition"
    : "flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left font-semibold";
  const ativo = (sel: boolean) => (escuro ? (sel ? "bg-white/15 text-white" : "text-mata-200 hover:bg-white/5") : sel ? "bg-mata-50 text-mata-800" : "text-mata-950");
  return (
    <div>
      <button className={`${base} ${ativo(dentro && !aberto)}`} onClick={() => setAberto((a) => !a)} aria-expanded={aberto}>
        <span className={`${escuro ? "w-5 text-base" : "w-6 text-lg"} text-center`}>{icone}</span>
        <span className="flex-1">{rotulo}</span>
        <span className={`text-xs transition ${aberto ? "rotate-180" : ""}`}>▾</span>
      </button>
      {aberto && (
        <div className={`mt-1 space-y-1 border-l ${escuro ? "ml-5 border-white/15 pl-2" : "ml-7 border-mata-100 pl-2"}`}>
          {visiveis.map((c) => (
            <button key={c.id} onClick={() => ir(c.id)} className={`${base} ${escuro ? "py-2" : "py-3"} ${ativo(pagina === c.id)}`}>
              <span className={`${escuro ? "w-5" : "w-6"} text-center`}>{c.icone}</span>
              {c.rotulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MenuMais({ pagina, ir, admin, fechar, onSair }: { pagina: Pagina; ir: Navegar; admin: boolean; fechar: () => void; onSair: () => void }) {
  useTravarRolagem(true);
  return (
    <div className="fixed inset-0 z-50 flex items-end overscroll-none bg-mata-950/50 lg:hidden" onClick={(e) => e.target === e.currentTarget && fechar()}>
      <div className="animar-folha max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-stone-200" />
        {ITENS.filter((i) => !BARRA_INFERIOR.includes(i.id)).map((i) => (
          <button
            key={i.id}
            onClick={() => ir(i.id)}
            className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left font-semibold ${pagina === i.id ? "bg-mata-50 text-mata-800" : "text-mata-950"}`}
          >
            <span className="w-6 text-center text-lg">{i.icone}</span>
            {i.rotulo}
          </button>
        ))}
        <Grupo rotulo="Configurações" icone="⚙" itens={GRUPO_CONFIG} pagina={pagina} ir={ir} admin={admin} />
        <div className="my-2 border-t border-stone-100" />
        <button className="flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left font-semibold text-red-700" onClick={onSair}>
          <span className="w-6 text-center text-lg">⎋</span>
          Sair
        </button>
      </div>
    </div>
  );
}
