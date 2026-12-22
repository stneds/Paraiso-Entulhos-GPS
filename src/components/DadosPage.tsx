"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { baixarArquivo, csvCaixas, csvPagamentos, hoje } from "@/lib/utils";
import { Cabecalho, Painel, btn, useUI } from "./ui";

export function DadosPage() {
  const { caixas, locacoes, pagamentos, historico, pendentes, sincronizar, descartarPendentes } = useStore();
  const { confirmar } = useUI();
  const [instalado, setInstalado] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lido do navegador após montar
    setInstalado(window.matchMedia("(display-mode: standalone)").matches);
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent));
  }, []);

  return (
    <>
      <Cabecalho titulo="Dados e backup" descricao="Planilhas e cópia de segurança dos dados." />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Só aparece se houver alterações feitas sem internet que ainda não subiram */}
        {pendentes.length > 0 && (
          <Painel titulo="Alterações ainda não enviadas" className="border-amber-200 bg-amber-50 lg:col-span-2">
            <p className="text-sm text-amber-900">
              Há {pendentes.length} alteração(ões) feitas neste aparelho que ainda não foram enviadas. Elas sobem sozinhas quando a internet voltar.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btn.primario} onClick={() => sincronizar()}>
                Enviar agora
              </button>
              <button
                className={btn.perigo}
                onClick={async () => {
                  if (await confirmar("Descartar as alterações ainda não enviadas? Elas serão perdidas.", { confirmar: "Descartar", perigo: true })) await descartarPendentes();
                }}
              >
                Descartar
              </button>
            </div>
          </Painel>
        )}

        <Painel titulo="Exportar registros">
          <p className="text-sm text-stone-600">
            <strong>Caixas</strong> e <strong>Financeiro</strong> geram planilhas que abrem no Excel. O <strong>Backup</strong> é uma cópia completa dos dados para
            guardar em segurança (recomendado uma vez por semana).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={btn.secundario} onClick={() => csvCaixas(caixas)}>
              Caixas (CSV)
            </button>
            <button className={btn.secundario} onClick={() => csvPagamentos(pagamentos)}>
              Financeiro (CSV)
            </button>
            <button
              className={btn.primario}
              onClick={() => baixarArquivo(`paraiso-backup-${hoje()}.json`, JSON.stringify({ caixas, locacoes, pagamentos, historico }, null, 2), "application/json")}
            >
              Backup (JSON)
            </button>
          </div>
          <p className="mt-2 text-xs text-stone-500">Arquivos exportados não são criptografados; guarde-os com cuidado.</p>
        </Painel>

        {!instalado && (
          <Painel titulo="Instalar no celular">
            {ios ? (
              <p className="text-sm text-stone-600">
                No Safari, toque em <strong>Compartilhar</strong> ⎋ e depois em <strong>Adicionar à Tela de Início</strong>.
              </p>
            ) : (
              <p className="text-sm text-stone-600">
                No Chrome, abra o menu <strong>⋮</strong> e toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
              </p>
            )}
          </Painel>
        )}

      </div>
    </>
  );
}
