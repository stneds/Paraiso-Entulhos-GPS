"use client";

import { useEffect } from "react";
import { StoreProvider, useStore } from "@/lib/store";
import { UIProvider } from "@/components/ui";
import { TrocarSenha } from "@/modules/auth/TrocarSenha";
import { Logo } from "@/components/brand/Logo";
import { Login } from "@/modules/auth/Login";
import { Sistema } from "./Sistema";

export default function App() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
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
