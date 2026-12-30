"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LayerGroup, Map as LMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { useStore } from "@/lib/store";
import type { Alerta, Caixa } from "@/lib/types";
import { alerta, naRua } from "@/lib/utils";
import { Cabecalho, Painel, Tag, Vazio, btn } from "@/components/ui";
import { CartaoCaixa } from "@/modules/boxes/components/CartaoCaixa";
import { useRecolhimento } from "@/modules/boxes/components/useRecolhimento";
import { JanelaCaixa, type AberturaCaixa } from "@/modules/boxes/forms/CaixaForm";

/** Centro de Teresina-PI. */
const CENTRO: [number, number] = [-5.0892, -42.8019];

const FILTROS = ["TODAS", "VENCIDO", "RECOLHER", "VENCE HOJE", "NO PRAZO"] as const;
type Filtro = (typeof FILTROS)[number];
const ROTULO_FILTRO: Record<Filtro, string> = {
  TODAS: "Todas",
  VENCIDO: "Vencidas",
  RECOLHER: "Recolher",
  "VENCE HOJE": "Vence hoje",
  "NO PRAZO": "No prazo",
};

function cor(a: Alerta): string {
  if (a === "VENCIDO" || a === "RECOLHER") return "#b91c1c";
  if (a === "VENCE HOJE" || a === "SEM PRAZO") return "#d97706";
  return "#166344";
}

/** Número curto para escrever no pino ("caixa 07" → "07"). */
function rotuloPino(codigo: string): string {
  const n = codigo.match(/\d+/g);
  return n ? n[n.length - 1] : codigo.slice(0, 3).toUpperCase();
}

const GRAVIDADE: Record<string, number> = {
  "#b91c1c": 2,
  "#d97706": 1,
  "#166344": 0,
};

/** Pino com o número da caixa; num ponto com várias caixas mostra a quantidade e a cor mais grave. */
function pino(grupo: Caixa[], selecionado: boolean): string {
  const k = selecionado ? 1.3 : 1;
  const w = Math.round(36 * k);
  const h = Math.round(48 * k);
  const corPino = grupo.map((c) => cor(alerta(c))).sort((a, b) => GRAVIDADE[b] - GRAVIDADE[a])[0];
  const texto = grupo.length > 1 ? `${grupo.length}×` : rotuloPino(grupo[0].codigo);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 36 48"><path d="M18 47s16-16.3 16-28.5A16 16 0 0 0 2 18.5C2 30.7 18 47 18 47z" fill="${corPino}" stroke="${selecionado ? "#edbd5d" : "#fff"}" stroke-width="${selecionado ? 3.5 : 2.5}"/><text x="18" y="23" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="800" fill="#fff">${texto}</text></svg>`;
}

const temLocal = (c: Caixa) => c.gps_lat != null && c.gps_lng != null;
/** Caixas a ~1 m uma da outra viram um único pino. */
const chaveLocal = (c: Caixa) => `${c.gps_lat!.toFixed(5)},${c.gps_lng!.toFixed(5)}`;

/** Mapa navegável com as caixas que estão na rua e têm o local de entrega marcado. */
export function MapaCaixas() {
  const { caixas } = useStore();
  const confirmarRecolhimento = useRecolhimento();
  const elRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<LMap | null>(null);
  const camadaRef = useRef<LayerGroup | null>(null);
  const LRef = useRef<typeof import("leaflet") | null>(null);
  const enquadrouRef = useRef(false);
  const cartaoRef = useRef<HTMLDivElement>(null);
  const [pronto, setPronto] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("TODAS");
  const [selId, setSelId] = useState<string | null>(null);
  const [selLocal, setSelLocal] = useState<string | null>(null);
  const [janela, setJanela] = useState<AberturaCaixa | null>(null);
  const [verSemLocal, setVerSemLocal] = useState(false);

  const rua = useMemo(() => caixas.filter(naRua), [caixas]);
  const filtradas = useMemo(() => rua.filter((c) => filtro === "TODAS" || alerta(c) === filtro), [rua, filtro]);
  const noMapa = useMemo(() => filtradas.filter(temLocal), [filtradas]);
  const semLocal = useMemo(() => filtradas.filter((c) => !temLocal(c)), [filtradas]);
  const selecionada = caixas.find((c) => c.id === selId) ?? null;
  const grupos = useMemo(() => {
    const m = new Map<string, Caixa[]>();
    for (const c of noMapa) m.set(chaveLocal(c), [...(m.get(chaveLocal(c)) ?? []), c]);
    return m;
  }, [noMapa]);
  const grupoSel = selLocal ? (grupos.get(selLocal) ?? null) : null;

  // Cria o mapa uma vez (Leaflet só roda no navegador).
  useEffect(() => {
    let cancelado = false;
    import("leaflet")
      .then((L) => {
        if (cancelado || !elRef.current || mapaRef.current) return;
        LRef.current = L;
        const mapa = L.map(elRef.current).setView(CENTRO, 12);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
        })
          .on("tileerror", () => setFalhou(true))
          .addTo(mapa);
        camadaRef.current = L.layerGroup().addTo(mapa);
        mapa.on("click", () => {
          setSelId(null);
          setSelLocal(null);
        });
        mapaRef.current = mapa;
        setPronto(true);
      })
      .catch(() => setFalhou(true));
    return () => {
      cancelado = true;
      mapaRef.current?.remove();
      mapaRef.current = null;
      camadaRef.current = null;
    };
  }, []);

  // Redesenha os pinos quando os dados, o filtro ou a seleção mudam.
  useEffect(() => {
    const L = LRef.current;
    const mapa = mapaRef.current;
    const camada = camadaRef.current;
    if (!pronto || !L || !mapa || !camada) return;
    camada.clearLayers();
    for (const [chave, grupo] of grupos) {
      const sel = chave === selLocal;
      const k = sel ? 1.3 : 1;
      const icone = L.divIcon({
        html: pino(grupo, sel),
        className: "",
        iconSize: [36 * k, 48 * k],
        iconAnchor: [18 * k, 47 * k],
      });
      L.marker([grupo[0].gps_lat!, grupo[0].gps_lng!], {
        icon: icone,
        title: grupo.map((c) => c.codigo).join(", "),
        zIndexOffset: sel ? 1000 : 0,
      })
        .on("click", (e) => {
          e.originalEvent?.stopPropagation();
          setSelLocal(chave);
          setSelId(grupo.length === 1 ? grupo[0].id : null);
        })
        .addTo(camada);
    }
    if (!enquadrouRef.current && noMapa.length) {
      enquadrouRef.current = true;
      const limites = L.latLngBounds(noMapa.map((c) => [c.gps_lat!, c.gps_lng!] as [number, number]));
      mapa.fitBounds(limites, { padding: [40, 40], maxZoom: 15 });
    }
  }, [pronto, noMapa, grupos, selLocal]);

  // No celular o cartão fica abaixo do mapa: rola até ele ao escolher um pino.
  useEffect(() => {
    if ((selId || selLocal) && window.matchMedia("(max-width: 1023px)").matches)
      cartaoRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
  }, [selId, selLocal]);

  function enquadrarTodas() {
    const L = LRef.current;
    if (!L || !mapaRef.current || !noMapa.length) return;
    mapaRef.current.fitBounds(L.latLngBounds(noMapa.map((c) => [c.gps_lat!, c.gps_lng!] as [number, number])), { padding: [40, 40], maxZoom: 15 });
  }

  function focar(c: Caixa) {
    setSelId(c.id);
    setSelLocal(chaveLocal(c));
    mapaRef.current?.setView([c.gps_lat!, c.gps_lng!], Math.max(mapaRef.current.getZoom(), 16));
  }

  return (
    <>
      <Cabecalho titulo="Mapa de caixas" descricao="Onde está cada caixa na rua. Toque em um pino para ver as informações." />

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {FILTROS.map((f) => (
          <button
            key={f}
            onClick={() => setFiltro(f)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${filtro === f ? "bg-mata-700 text-white" : "bg-white text-stone-600 ring-1 ring-mata-100"}`}
          >
            {ROTULO_FILTRO[f]}
          </button>
        ))}
        <span className="ml-auto flex flex-wrap gap-3 text-[11px] text-stone-600">
          <Legenda cor="#166344" texto="No prazo" />
          <Legenda cor="#d97706" texto="Vence hoje / sem prazo" />
          <Legenda cor="#b91c1c" texto="Vencida / recolher" />
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div>
          <div className="relative">
            <div ref={elRef} className="relative z-0 h-[58dvh] w-full overflow-hidden rounded-2xl border border-mata-100 bg-stone-100 shadow-sm lg:h-[calc(100dvh-15rem)]" />
            {noMapa.length > 0 && (
              <button className={`${btn.secundario} absolute right-3 top-3 z-[500] bg-white py-1.5 text-xs shadow`} onClick={enquadrarTodas}>
                Ver todas
              </button>
            )}
          </div>
          <p className="mt-1.5 text-xs text-stone-500">
            {noMapa.length} de {filtradas.length} caixa(s) na rua com local marcado.
            {falhou && <span className="text-amber-800"> O mapa não carregou (sem internet?).</span>}
          </p>
        </div>

        <div className="space-y-3" ref={cartaoRef}>
          {grupoSel && grupoSel.length > 1 && (
            <Painel>
              <p className="text-sm font-bold text-mata-900">{grupoSel.length} caixas neste local</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {grupoSel.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelId(c.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition ${selId === c.id ? "bg-mata-700 text-white" : "bg-white text-stone-700 ring-1 ring-mata-100"}`}
                  >
                    {c.codigo}
                  </button>
                ))}
              </div>
              {!selecionada && <p className="mt-2 text-xs text-stone-500">Escolha uma caixa para ver as informações.</p>}
            </Painel>
          )}
          {selecionada ? (
            <CartaoCaixa
              caixa={selecionada}
              onEditar={() => setJanela({ tipo: "editar", caixa: selecionada })}
              onNovaLocacao={() => setJanela({ tipo: "locacao", caixa: selecionada })}
              onRecolher={async () => {
                await confirmarRecolhimento(selecionada);
              }}
              onTrocar={() => setJanela({ tipo: "trocar", caixa: selecionada })}
              onCancelar={() => setJanela({ tipo: "cancelar", caixa: selecionada })}
            />
          ) : grupoSel ? null : noMapa.length ? (
            <Painel>
              <p className="text-sm text-stone-600">Toque em um pino no mapa para ver cliente, endereço, prazos e pagamento da caixa.</p>
              <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                {noMapa.map((c) => (
                  <li key={c.id}>
                    <button className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-mata-50" onClick={() => focar(c)}>
                      <span className="min-w-0">
                        <span className="font-semibold capitalize text-mata-900">{c.codigo}</span>
                        <span className="block truncate text-xs text-stone-500">{c.cliente || "Cliente não informado"}</span>
                      </span>
                      <Tag valor={alerta(c)} />
                    </button>
                  </li>
                ))}
              </ul>
            </Painel>
          ) : (
            <Vazio>Nenhuma caixa com local marcado neste filtro.</Vazio>
          )}

          {semLocal.length > 0 && (
            <Painel>
              <button
                className="flex w-full items-center justify-between text-left text-sm font-bold text-mata-900"
                onClick={() => setVerSemLocal((v) => !v)}
                aria-expanded={verSemLocal}
              >
                <span>Sem local no mapa ({semLocal.length})</span>
                <span className={`text-xs transition ${verSemLocal ? "rotate-180" : ""}`}>▾</span>
              </button>
              <p className="mt-1 text-xs text-stone-500">Marque o local de entrega editando a locação para a caixa aparecer no mapa.</p>
              {verSemLocal && (
                <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
                  {semLocal.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-stone-50">
                      <span className="min-w-0">
                        <span className="font-semibold capitalize text-mata-900">{c.codigo}</span>
                        <span className="block truncate text-xs text-stone-500">{[c.cliente, c.endereco].filter(Boolean).join(" · ") || "Sem dados"}</span>
                      </span>
                      <button className={`${btn.secundario} shrink-0 py-1.5 text-xs`} onClick={() => setJanela({ tipo: "locacao", caixa: c, editar: true })}>
                        📍 Marcar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Painel>
          )}
        </div>
      </div>

      {janela && <JanelaCaixa abertura={janela} onFechar={() => setJanela(null)} />}
    </>
  );
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="size-2.5 rounded-full" style={{ background: cor }} />
      {texto}
    </span>
  );
}
