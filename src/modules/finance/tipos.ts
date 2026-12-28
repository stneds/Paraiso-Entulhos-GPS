import type { Locacao } from "@/lib/types";
import type { ResumoFinanceiro } from "@/lib/utils";

export type Aba = "pendentes" | "inadimplentes" | "recebidos" | "planilha";

export interface Linha {
  l: Locacao;
  f: ResumoFinanceiro;
  cliente: string;
  telefone: string | null;
  situacaoCaixa: string;
}
