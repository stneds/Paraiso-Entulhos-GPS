import { useStore } from "@/lib/store";
import type { Caixa } from "@/lib/types";
import { useUI } from "@/components/ui";

/** Pergunta e confirma o recolhimento (a caixa volta DISPONÍVEL). */
export function useRecolhimento() {
  const { recolher } = useStore();
  const { aviso, confirmar } = useUI();
  return async function confirmarRecolhimento(c: Caixa) {
    if (!(await confirmar(`Confirma que a ${c.codigo} já foi retirada de ${c.endereco || "endereço não informado"}? Ela volta como DISPONÍVEL.`, { confirmar: "Recolhida" })))
      return;
    try {
      await recolher(c.id);
      aviso(navigator.onLine ? `${c.codigo} recolhida e disponível.` : "Recolhimento salvo no celular; será enviado ao voltar a internet.");
    } catch (e) {
      aviso((e as Error).message);
    }
  };
}
