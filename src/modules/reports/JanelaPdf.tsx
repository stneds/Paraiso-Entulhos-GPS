"use client";

import { Modal, btn, useUI } from "@/components/ui";
import { abrirPdf, baixarPdf, compartilharPdf, podeCompartilharArquivo } from "@/lib/pdf";

/** PDF pronto: enviar pelo WhatsApp (menu de compartilhamento), baixar ou abrir. */
export function JanelaPdf({ pdf, onFechar }: { pdf: { arquivo: Blob; nome: string; titulo: string; linhas: number }; onFechar: () => void }) {
  const { aviso } = useUI();
  const compartilhar = podeCompartilharArquivo();
  const kb = Math.max(1, Math.round(pdf.arquivo.size / 1024));
  return (
    <Modal aberto titulo="PDF pronto" onFechar={onFechar}>
      <div className="flex items-center gap-3 rounded-2xl bg-mata-50 p-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-red-600 text-xs font-extrabold text-white">PDF</div>
        <div className="min-w-0">
          <div className="truncate font-semibold text-mata-950">{pdf.nome}</div>
          <div className="text-xs text-stone-500">
            {pdf.titulo} · {pdf.linhas} linha(s) · {kb} KB
          </div>
        </div>
      </div>
      <div className="mt-4 grid gap-2">
        {compartilhar && (
          <button
            className={`${btn.primario} w-full py-3`}
            onClick={async () => {
              try {
                if ((await compartilharPdf(pdf.arquivo, pdf.nome, pdf.titulo)) === "ok") onFechar();
              } catch (e) {
                aviso("Não foi possível compartilhar: " + (e as Error).message + ". Use Baixar PDF.");
              }
            }}
          >
            Enviar no WhatsApp / compartilhar
          </button>
        )}
        <button
          className={`${compartilhar ? btn.secundario : btn.primario} w-full py-3`}
          onClick={() => {
            baixarPdf(pdf.arquivo, pdf.nome);
            aviso("PDF salvo nos downloads.");
          }}
        >
          Baixar PDF
        </button>
        <button className={`${btn.secundario} w-full py-3`} onClick={() => abrirPdf(pdf.arquivo)}>
          Visualizar PDF
        </button>
      </div>
      {!compartilhar && <p className="mt-3 text-xs text-stone-500">Neste aparelho o envio direto não está disponível: baixe o PDF e anexe na conversa do WhatsApp.</p>}
    </Modal>
  );
}
