"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { btn } from "@/components/ui";

export interface Ponto {
  lat: number;
  lng: number;
}

/** Centro de Teresina-PI, usado quando ainda não há ponto marcado. */
const CENTRO: Ponto = { lat: -5.0892, lng: -42.8019 };

const PINO = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="46" viewBox="0 0 34 46"><path d="M17 45s15-15.4 15-27A15 15 0 0 0 2 18c0 11.6 15 27 15 27z" fill="#166344" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="17.5" r="6" fill="#edbd5d"/></svg>`;

/**
 * Mapa para escolher o local de entrega: busca o endereço digitado e permite
 * tocar no mapa (ou arrastar o pino) para ajustar o ponto exato.
 */
export function MapaSeletor({ ponto, endereco, onChange }: { ponto: Ponto | null; endereco: string; onChange: (p: Ponto | null) => void }) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<LMap | null>(null);
  const pinoRef = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [status, setStatus] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Cria o mapa uma vez (Leaflet só roda no navegador).
  useEffect(() => {
    let cancelado = false;
    import("leaflet")
      .then((L) => {
        if (cancelado || !elRef.current || mapaRef.current) return;
        const inicio = ponto ?? CENTRO;
        const mapa = L.map(elRef.current, {
          zoomControl: true,
          attributionControl: true,
        }).setView([inicio.lat, inicio.lng], ponto ? 17 : 13);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
        })
          .on("tileerror", () => setFalhou(true))
          .addTo(mapa);
        const icone = L.divIcon({
          html: PINO,
          className: "",
          iconSize: [34, 46],
          iconAnchor: [17, 45],
        });
        const colocar = (p: Ponto) => {
          if (!pinoRef.current) {
            pinoRef.current = L.marker([p.lat, p.lng], {
              icon: icone,
              draggable: true,
            }).addTo(mapa);
            pinoRef.current.on("dragend", () => {
              const ll = pinoRef.current!.getLatLng();
              onChangeRef.current({ lat: ll.lat, lng: ll.lng });
            });
          } else pinoRef.current.setLatLng([p.lat, p.lng]);
        };
        if (ponto) colocar(ponto);
        mapa.on("click", (e) => {
          colocar({ lat: e.latlng.lat, lng: e.latlng.lng });
          onChangeRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
        });
        mapaRef.current = mapa;
        // O mapa nasce dentro de um modal animado: recalcula o tamanho depois de aparecer.
        setTimeout(() => mapa.invalidateSize(), 250);
      })
      .catch(() => setFalhou(true));
    return () => {
      cancelado = true;
      mapaRef.current?.remove();
      mapaRef.current = null;
      pinoRef.current = null;
    };
    // O ponto inicial só é usado na criação; mudanças depois vêm do próprio mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ponto apagado por fora (botão Limpar).
  useEffect(() => {
    if (!ponto && pinoRef.current) {
      pinoRef.current.remove();
      pinoRef.current = null;
    }
  }, [ponto]);

  function irPara(p: Ponto, zoom = 17) {
    mapaRef.current?.setView([p.lat, p.lng], zoom);
    mapaRef.current?.fire("click", { latlng: { lat: p.lat, lng: p.lng } });
  }

  async function localizarEndereco() {
    const texto = endereco.trim();
    if (!texto) {
      setStatus("Digite o endereço acima para localizar no mapa.");
      return;
    }
    setBuscando(true);
    setStatus("Procurando endereço…");
    try {
      const consulta = /teresina/i.test(texto) ? texto : `${texto}, Teresina, PI`;
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(consulta)}`;
      const r = await fetch(url, { headers: { Accept: "application/json" } });
      const lista = (await r.json()) as { lat: string; lon: string }[];
      if (!lista.length) {
        setStatus("Endereço não encontrado. Toque no mapa para marcar o local.");
        return;
      }
      irPara({ lat: Number(lista[0].lat), lng: Number(lista[0].lon) });
      setStatus("Confira o pino. Toque no mapa ou arraste o pino para ajustar.");
    } catch {
      setStatus("Sem conexão para buscar o endereço. Toque no mapa para marcar o local.");
    } finally {
      setBuscando(false);
    }
  }

  function minhaPosicao() {
    if (!navigator.geolocation) return setStatus("Localização indisponível neste aparelho.");
    setStatus("Buscando sua posição…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        irPara({ lat: p.coords.latitude, lng: p.coords.longitude });
        setStatus("Pino colocado na sua posição atual. Ajuste se necessário.");
      },
      () => setStatus("Não foi possível obter sua posição. Verifique a permissão de localização."),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-2">
        <button type="button" className={`${btn.secundario} flex-1 bg-white py-2`} onClick={localizarEndereco} disabled={buscando}>
          ⌕ Localizar endereço
        </button>
        <button type="button" className={`${btn.secundario} bg-white py-2`} onClick={minhaPosicao} title="Usar quando estiver no local da entrega">
          ◎ Estou no local
        </button>
      </div>
      <div ref={elRef} className="relative z-0 h-64 w-full overflow-hidden rounded-xl border border-mata-200 bg-stone-100 sm:h-72" />
      {falhou && <p className="mt-1 text-xs text-amber-800">O mapa não carregou (sem internet?). Você pode salvar sem marcar o local.</p>}
      <div className="mt-1.5 flex items-start justify-between gap-2 text-xs text-stone-600">
        <span>{status || (ponto ? "Local marcado. Toque no mapa ou arraste o pino para mudar." : "Toque no mapa para marcar onde a caixa será entregue.")}</span>
        {ponto && (
          <button
            type="button"
            className="shrink-0 font-semibold text-red-700"
            onClick={() => {
              onChange(null);
              setStatus("");
            }}
          >
            Limpar
          </button>
        )}
      </div>
    </div>
  );
}
