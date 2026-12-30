"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { useUI } from "@/components/ui";
import { Dashboard } from "@/modules/home/Dashboard";
import { CaixasPage } from "@/modules/boxes/control/CaixasPage";
import { MapaCaixas } from "@/modules/boxes/map/MapaCaixas";
import { FinanceiroPage } from "@/modules/finance/FinanceiroPage";
import { RelatoriosPage } from "@/modules/reports/RelatoriosPage";
import { HistoricoPage } from "@/modules/history/HistoricoPage";
import { DadosPage } from "@/modules/data/DadosPage";
import { ClientesPage } from "@/modules/settings/clients/ClientesPage";
import { MateriaisPage } from "@/modules/settings/materials/MateriaisPage";
import { BackupPage } from "@/modules/settings/backup/BackupPage";
import { UsuariosPage } from "@/modules/settings/users/UsuariosPage";
import { BuscarPage } from "@/modules/search/BuscarPage";
import { LogoComNome } from "@/components/brand/Logo";
import { AbasCaixas, BotaoBarra, Grupo, MenuMais } from "./Menu";
import { BARRA_INFERIOR, GRUPO_CAIXAS, GRUPO_CONFIG, ITENS, type Navegar, PAGINAS_CAIXAS, type Pagina } from "./navegacao";
import { StatusSync } from "./StatusSync";

export function Sistema() {
  const { perfil, erroSync, modoOffline } = useStore();
  const [pagina, setPagina] = useState<Pagina>("inicio");
  const [filtro, setFiltro] = useState("TODOS");
  const [mais, setMais] = useState(false);
  const { sair } = useStore();
  const { aviso, confirmar } = useUI();
  const admin = perfil?.papel === "admin";

  async function pedirSaida() {
    if (
      !(await confirmar(`Sair da conta de ${perfil?.nome}?`, {
        confirmar: "Sair",
      }))
    )
      return;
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
    clientes: <ClientesPage />,
    materiais: <MateriaisPage />,
    usuarios: <UsuariosPage />,
    backup: <BackupPage />,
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
            <BotaoBarra
              key={id}
              ativo={pagina === id || (id === "caixas" && PAGINAS_CAIXAS.includes(pagina))}
              icone={item.icone}
              rotulo={id === "inicio" ? "Início" : item.rotulo}
              onClick={() => ir(id)}
            />
          );
        })}
        <BotaoBarra ativo={!BARRA_INFERIOR.includes(pagina) && !PAGINAS_CAIXAS.includes(pagina)} icone="⋯" rotulo="Mais" onClick={() => setMais(true)} />
      </nav>

      {mais && <MenuMais pagina={pagina} ir={ir} admin={admin} fechar={() => setMais(false)} onSair={pedirSaida} />}
    </div>
  );
}
