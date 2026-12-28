import { useEffect } from "react";

// ---------------------------------------------------------------------
// Trava de rolagem da página enquanto há janelas abertas
// ---------------------------------------------------------------------
let travas = 0;

let posicaoSalva = 0;

/**
 * Impede que a página de fundo role enquanto uma janela está aberta.
 * Usa body "position: fixed" (o único jeito que funciona no Safari do iPhone)
 * e um contador, para janelas abertas uma sobre a outra (ex.: confirmação sobre um modal).
 */
export function useTravarRolagem(ativo: boolean) {
  useEffect(() => {
    if (!ativo) return;
    if (travas++ === 0) {
      posicaoSalva = window.scrollY;
      const b = document.body.style;
      const larguraBarra = window.innerWidth - document.documentElement.clientWidth;
      b.position = "fixed";
      b.top = `-${posicaoSalva}px`;
      b.left = "0";
      b.right = "0";
      b.width = "100%";
      b.overflow = "hidden";
      if (larguraBarra > 0) b.paddingRight = `${larguraBarra}px`; // evita a página "pular" no computador
      document.documentElement.style.overscrollBehavior = "none";
    }
    return () => {
      if (--travas === 0) {
        const b = document.body.style;
        b.position = b.top = b.left = b.right = b.width = b.overflow = b.paddingRight = "";
        document.documentElement.style.overscrollBehavior = "";
        window.scrollTo(0, posicaoSalva);
      }
    };
  }, [ativo]);
}
