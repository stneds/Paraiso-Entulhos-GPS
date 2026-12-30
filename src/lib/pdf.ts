// Geração de relatórios em PDF no próprio aparelho (sem servidor) e envio pelo
// menu de compartilhamento do celular (WhatsApp, e-mail…) ou download.

export interface ColunaPdf {
  titulo: string;
  alinhar?: "left" | "right" | "center";
  largura?: number; // mm
}

export interface RelatorioPdf {
  titulo: string;
  /** Linhas abaixo do título (período, filtros…). */
  detalhes: string[];
  /** Indicadores do topo. */
  resumo: { rotulo: string; valor: string; alerta?: boolean }[];
  colunas: ColunaPdf[];
  linhas: string[][];
  /** Células a destacar em vermelho: [linha, coluna]. */
  destacar?: (linha: number, coluna: number) => boolean;
  paisagem?: boolean;
  rodapeTabela?: string[];
  /** Tabelas menores depois da principal. */
  extras?: { titulo: string; colunas: ColunaPdf[]; linhas: string[][] }[];
}

const VERDE: [number, number, number] = [20, 61, 46];
const VERDE_CLARO: [number, number, number] = [236, 244, 239];
const VERMELHO: [number, number, number] = [185, 28, 28];
const CINZA: [number, number, number] = [110, 110, 110];

/** As fontes padrão do PDF só têm caracteres latinos: troca o resto por equivalentes. */
function limpar(t: string): string {
  return t
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/[—–]/g, "-")
    .replace(/…/g, "...")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x00-\xff]/g, "");
}

let logoCache: Promise<string | null> | null = null;
/** Logo reduzido e em JPEG (fundo branco): deixa o PDF leve para enviar no WhatsApp. */
function carregarLogo(): Promise<string | null> {
  logoCache ??= new Promise<string | null>((ok) => {
    const img = new Image();
    img.onload = () => {
      const w = 620;
      const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return ok(null);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      ok(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = () => ok(null);
    img.src = "/logo/paraiso-entulho-horizontal-claro.png";
  });
  return logoCache;
}

/** Monta o PDF e devolve o arquivo. */
export async function gerarPdf(r: RelatorioPdf): Promise<Blob> {
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([import("jspdf"), import("jspdf-autotable"), carregarLogo()]);
  const doc = new jsPDF({ orientation: r.paisagem ? "landscape" : "portrait", unit: "mm", format: "a4", compress: true });
  const larg = doc.internal.pageSize.getWidth();
  const alt = doc.internal.pageSize.getHeight();
  const m = 12;
  const emitido = new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

  // Cabeçalho
  let y = m;
  if (logo) {
    doc.addImage(logo, "JPEG", m, y - 2, 52, 15, undefined, "FAST");
  } else {
    doc
      .setFont("helvetica", "bold")
      .setFontSize(16)
      .setTextColor(...VERDE)
      .text("PARAÍSO ENTULHO", m, y + 7);
  }
  doc
    .setFont("helvetica", "normal")
    .setFontSize(8)
    .setTextColor(...CINZA)
    .text(limpar(`Emitido em ${emitido}`), larg - m, y + 3, { align: "right" });
  y += 18;
  doc
    .setDrawColor(...VERDE)
    .setLineWidth(0.6)
    .line(m, y, larg - m, y);
  y += 7;

  doc
    .setFont("helvetica", "bold")
    .setFontSize(14)
    .setTextColor(...VERDE)
    .text(limpar(r.titulo), m, y);
  y += 5.5;
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(60, 60, 60);
  for (const d of r.detalhes) {
    doc.text(limpar(d), m, y);
    y += 4.6;
  }
  y += 1.5;

  // Indicadores em caixas
  if (r.resumo.length) {
    const gap = 2.5;
    const porLinha = Math.min(r.resumo.length, r.paisagem ? 7 : 4);
    const w = (larg - 2 * m - gap * (porLinha - 1)) / porLinha;
    r.resumo.forEach((k, i) => {
      const col = i % porLinha;
      const lin = Math.floor(i / porLinha);
      const x = m + col * (w + gap);
      const yy = y + lin * 16;
      doc.setFillColor(...VERDE_CLARO).roundedRect(x, yy, w, 13.5, 2, 2, "F");
      doc
        .setFont("helvetica", "normal")
        .setFontSize(7.5)
        .setTextColor(...CINZA)
        .text(limpar(k.rotulo), x + 2.5, yy + 4.6);
      doc
        .setFont("helvetica", "bold")
        .setFontSize(11.5)
        .setTextColor(...(k.alerta ? VERMELHO : VERDE))
        .text(limpar(k.valor), x + 2.5, yy + 10.8);
    });
    y += Math.ceil(r.resumo.length / porLinha) * 16 + 2;
  }

  // Tabela
  const colunas = r.colunas.map((c) => limpar(c.titulo));
  const estilos: Record<number, { halign?: "left" | "right" | "center"; cellWidth?: number }> = {};
  r.colunas.forEach((c, i) => (estilos[i] = { halign: c.alinhar ?? "left", ...(c.largura ? { cellWidth: c.largura } : {}) }));
  autoTable(doc, {
    startY: y,
    head: [colunas],
    body: r.linhas.map((l) => l.map(limpar)),
    foot: r.rodapeTabela ? [r.rodapeTabela.map(limpar)] : undefined,
    showFoot: "lastPage",
    margin: { left: m, right: m, bottom: 14 },
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.8, overflow: "linebreak", textColor: [30, 30, 30], lineColor: [225, 230, 227], lineWidth: 0.1 },
    headStyles: { fillColor: VERDE, textColor: 255, fontStyle: "bold", fontSize: 8 },
    footStyles: { fillColor: VERDE_CLARO, textColor: VERDE, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [249, 250, 249] },
    columnStyles: estilos,
    didParseCell: (c) => {
      if (c.section === "body" && r.destacar?.(c.row.index, c.column.index)) {
        c.cell.styles.textColor = VERMELHO;
        c.cell.styles.fontStyle = "bold";
      }
    },
  });

  for (const e of r.extras ?? []) {
    let topo = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    if (topo > alt - 35) {
      doc.addPage();
      topo = m + 5;
    }
    doc
      .setFont("helvetica", "bold")
      .setFontSize(11)
      .setTextColor(...VERDE)
      .text(limpar(e.titulo), m, topo);
    autoTable(doc, {
      startY: topo + 3,
      head: [e.colunas.map((c) => limpar(c.titulo))],
      body: e.linhas.map((l) => l.map(limpar)),
      margin: { left: m, right: m, bottom: 14 },
      styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.8, overflow: "linebreak", textColor: [30, 30, 30], lineColor: [225, 230, 227], lineWidth: 0.1 },
      headStyles: { fillColor: VERDE, textColor: 255, fontStyle: "bold", fontSize: 8 },
      alternateRowStyles: { fillColor: [249, 250, 249] },
      columnStyles: Object.fromEntries(e.colunas.map((c, i) => [i, { halign: c.alinhar ?? "left", ...(c.largura ? { cellWidth: c.largura } : {}) }])),
    });
  }

  // Rodapé com numeração
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc
      .setFont("helvetica", "normal")
      .setFontSize(7.5)
      .setTextColor(...CINZA);
    doc.text(limpar("Paraíso Entulho · Locação de caçambas · Teresina-PI"), m, alt - 7);
    doc.text(`Página ${p} de ${total}`, larg - m, alt - 7, { align: "right" });
  }

  return doc.output("blob");
}

/** O aparelho consegue enviar arquivos pelo menu de compartilhamento (WhatsApp etc.)? */
export function podeCompartilharArquivo(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try {
    return navigator.canShare({ files: [new File([""], "teste.pdf", { type: "application/pdf" })] });
  } catch {
    return false;
  }
}

/** Abre o menu de compartilhamento com o PDF. Deve ser chamado direto do toque do usuário. */
export async function compartilharPdf(arquivo: Blob, nome: string, titulo: string): Promise<"ok" | "cancelado"> {
  const file = new File([arquivo], nome, { type: "application/pdf" });
  try {
    await navigator.share({ files: [file], title: titulo });
    return "ok";
  } catch (e) {
    if ((e as Error).name === "AbortError") return "cancelado";
    throw e;
  }
}

export function baixarPdf(arquivo: Blob, nome: string) {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function abrirPdf(arquivo: Blob) {
  const url = URL.createObjectURL(arquivo);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

/** Nome de arquivo seguro: "Prazo vencido" → "prazo-vencido". */
export function nomeArquivo(...partes: string[]): string {
  return (
    partes
      .filter(Boolean)
      .map((p) =>
        p
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, ""),
      )
      .filter(Boolean)
      .join("-")
      .slice(0, 90) + ".pdf"
  );
}
