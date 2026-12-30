import { useEffect } from "react";

// ---------------------------------------------------------------------
// Trava de rolagem da página enquanto há janelas abertas
// ---------------------------------------------------------------------
let travas = 0;
let posicaoSalva = 0;
let modoFixo = false;

/** iPhone/iPad (inclui iPad que se apresenta como Mac): o Safari ignora overflow hidden. */
function ehIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * Impede que a página de fundo role enquanto uma janela está aberta, com contador para
 * janelas abertas uma sobre a outra (ex.: confirmação sobre um modal).
 * - Computador e Android: overflow hidden no <html>; nada se mexe na tela.
 * - iPhone/iPad: body "position: fixed" (único jeito que funciona no Safari), guardando a posição.
 */
export function useTravarRolagem(ativo: boolean) {
  useEffect(() => {
    if (!ativo) return;
    if (travas++ === 0) {
      const html = document.documentElement.style;
      const b = document.body.style;
      const larguraBarra = window.innerWidth - document.documentElement.clientWidth;
      modoFixo = ehIOS();
      posicaoSalva = window.scrollY;
      html.overscrollBehavior = "none";
      if (modoFixo) {
        b.position = "fixed";
        b.top = `-${posicaoSalva}px`;
        b.left = "0";
        b.right = "0";
        b.width = "100%";
      } else {
        html.overflow = "hidden";
        if (larguraBarra > 0) html.paddingRight = `${larguraBarra}px`; // evita a página "pular" quando a barra de rolagem some
      }
    }
    return () => {
      if (--travas === 0) {
        const html = document.documentElement.style;
        const b = document.body.style;
        html.overscrollBehavior = html.overflow = html.paddingRight = "";
        if (modoFixo) {
          b.position = b.top = b.left = b.right = b.width = "";
          window.scrollTo(0, posicaoSalva);
        }
      }
    };
  }, [ativo]);
}
