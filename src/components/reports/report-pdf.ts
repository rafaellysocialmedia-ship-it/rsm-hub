/**
 * "Baixar PDF" do relatório: monta uma cópia escondida da página com 760 px de largura (igual no
 * celular e no computador), fotografa (html2canvas-pro, que entende as cores oklab do Tailwind 4)
 * e monta um PDF A4 em fatias, quebrando entre seções quando dá. Roda só no navegador.
 */
const WIDTH = 760;

export async function downloadReportPdf(root: HTMLElement, fileName: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);

  const holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = `position:fixed;left:-20000px;top:0;width:${WIDTH}px;background:#F7F3FB;pointer-events:none;`;
  const copy = root.cloneNode(true) as HTMLElement;
  copy.style.width = `${WIDTH}px`;
  copy.style.maxWidth = `${WIDTH}px`;
  holder.appendChild(copy);
  document.body.appendChild(holder);

  try {
    // Espera as imagens da cópia (logo, miniaturas).
    await Promise.all(
      Array.from(copy.querySelectorAll("img")).map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((ok) => {
              img.onload = img.onerror = () => ok();
            }),
      ),
    );
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const scale = 2;
    const canvas = await html2canvas(copy, {
      scale,
      useCORS: true,
      backgroundColor: "#F7F3FB",
      width: WIDTH,
      windowWidth: WIDTH,
      scrollX: 0,
      scrollY: 0,
    });

    // Pontos de quebra: o fim de cada bloco (capa, seções, rodapé), em pixels do canvas.
    const top0 = copy.getBoundingClientRect().top;
    const breaks = Array.from(copy.querySelectorAll<HTMLElement>("header, section, footer"))
      .map((el) => Math.round((el.getBoundingClientRect().bottom - top0) * scale))
      .filter((y) => y > 0)
      .sort((a, b) => a - b);

    const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 20;
    const contentW = pageW - margin * 2;
    const pxPerPt = canvas.width / contentW;
    const pageHpx = Math.floor((pageH - margin * 2) * pxPerPt);

    let y = 0;
    let first = true;
    while (y < canvas.height - 4) {
      let end = Math.min(y + pageHpx, canvas.height);
      if (end < canvas.height) {
        const fit = breaks.filter((b) => b > y + pageHpx * 0.3 && b + 12 * scale <= end).pop();
        if (fit) end = fit + 12 * scale;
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
      pdf.addImage(slice.toDataURL("image/jpeg", 0.9), "JPEG", margin, margin, contentW, (end - y) / pxPerPt);
      first = false;
      y = end;
    }
    pdf.save(fileName);
  } finally {
    holder.remove();
  }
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
