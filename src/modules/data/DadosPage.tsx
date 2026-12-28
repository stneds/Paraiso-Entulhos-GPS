"use client";

import { useEffect, useState } from "react";
import { buscarLocacoes, useStore } from "@/lib/store";
import { baixarArquivo, hoje } from "@/lib/utils";
import { Cabecalho, Painel, btn, useUI } from "@/components/ui";

export function DadosPage() {
  const { caixas, clientes, pagamentos, historico, pendentes, sincronizar, descartarPendentes } = useStore();
  const { aviso, confirmar } = useUI();
  const [gerando, setGerando] = useState(false);
  const [instalado, setInstalado] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lido do navegador após montar
    setInstalado(window.matchMedia("(display-mode: standalone)").matches);
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent));
  }, []);

  return (
    <>
      <Cabecalho titulo="Dados e backup" descricao="Cópia de segurança dos dados e instalação no celular." />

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

        <Painel titulo="Cópia de segurança">
          <p className="text-sm text-stone-600">
            Baixa uma cópia completa dos dados (caixas, clientes, todas as locações com os pagamentos e o histórico) para guardar em segurança. Recomendado uma vez por semana.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={btn.primario}
              disabled={gerando}
              onClick={async () => {
                setGerando(true);
                try {
                  const locacoes = await buscarLocacoes();
                  const caixasFisicas = caixas.map((c) => ({
                    id: c.id,
                    codigo: c.codigo,
                    situacao: c.situacao,
                    obs: c.obs,
                    locacao_id: c.locacao_id,
                  }));
                  baixarArquivo(
                    `paraiso-backup-${hoje()}.json`,
                    JSON.stringify(
                      {
                        gerado_em: new Date().toISOString(),
                        caixas: caixasFisicas,
                        clientes,
                        locacoes,
                        pagamentos_planilha: pagamentos,
                        historico,
                      },
                      null,
                      2,
                    ),
                    "application/json",
                  );
                } catch (e) {
                  aviso((e as Error).message);
                } finally {
                  setGerando(false);
                }
              }}
            >
              {gerando ? "Gerando…" : "Baixar backup (JSON)"}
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
