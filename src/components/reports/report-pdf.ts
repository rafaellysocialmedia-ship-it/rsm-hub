/**
 * "Baixar PDF" do relatório: fotografa a página (html2canvas) e monta um PDF A4 em fatias,
 * sem cortar seções no meio quando dá. Roda só no navegador.
 */
export async function downloadReportPdf(root: HTMLElement, fileName: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const width = 760;
  const canvas = await html2canvas(root, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#F7F3FB",
    windowWidth: width,
    width: root.scrollWidth,
    onclone: (doc) => {
      const el = doc.querySelector<HTMLElement>("[data-report-root]");
      if (el) {
        el.style.width = `${width}px`;
        el.style.maxWidth = `${width}px`;
      }
    },
  });

  // Pontos de quebra: o fim de cada seção (para não cortar uma seção no meio da página).
  const scale = canvas.width / root.getBoundingClientRect().width;
  const top0 = root.getBoundingClientRect().top;
  const breaks = Array.from(root.querySelectorAll<HTMLElement>("header, section, footer"))
    .map((el) => Math.round((el.getBoundingClientRect().bottom - top0) * scale))
    .filter((y) => y > 0)
    .sort((a, b) => a - b);

  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 18;
  const contentW = pageW - margin * 2;
  const pxPerPt = canvas.width / contentW;
  const pageHpx = Math.floor((pageH - margin * 2) * pxPerPt);

  let y = 0;
  let first = true;
  while (y < canvas.height - 2) {
    let end = Math.min(y + pageHpx, canvas.height);
    if (end < canvas.height) {
      const fit = breaks.filter((b) => b > y + pageHpx * 0.35 && b <= end).pop();
      if (fit) end = fit + Math.round(8 * scale);
    }
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = end - y;
    const ctx = slice.getContext("2d")!;
    ctx.fillStyle = "#F7F3FB";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, y, canvas.width, end - y, 0, 0, canvas.width, end - y);
    if (!first) pdf.addPage();
    pdf.setFillColor(247, 243, 251);
    pdf.rect(0, 0, pageW, pageH, "F");
    pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, contentW, (end - y) / pxPerPt);
    first = false;
    y = end;
  }
  pdf.save(fileName);
}

export function reportPdfName(clientName: string, month: string) {
  const slug = clientName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return `relatorio-${slug || "cliente"}-${month.slice(0, 7)}.pdf`;
}
