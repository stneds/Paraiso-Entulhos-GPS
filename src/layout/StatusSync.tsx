"use client";

import { useStore } from "@/lib/store";

// ---------------------------------------------------------------------
export function StatusSync() {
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
    <button
      onClick={() => sincronizar()}
      title={erroSync || "Toque para sincronizar"}
      className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white"
    >
      <span className={`size-2 rounded-full ${cor} ${sincronizando ? "animate-pulse" : ""}`} />
      {texto}
    </button>
  );
}
