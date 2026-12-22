import { jsPDF } from "jspdf";
import { type FinanceReport, details, kindLabel, money, reportTotals } from "./finance-report";

function pdfText(value: string) {
  return Array.from(value, (character) => {
    const code = character.charCodeAt(0);
    return code < 32 || (code >= 127 && code <= 159) ? " " : character;
  }).join("");
}

export function createFinancePdf(report: FinanceReport) {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const left = 17;
  const right = 193;
  const bottom = 277;
  let y = 20;

  pdf.setProperties({
    title: "Informe financiero",
    subject: `Período ${report.from} a ${report.to}`,
  });
  pdf.setTextColor("#15243C");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(23);
  pdf.text("Informe financiero", left, y);
  y += 10;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(12);
  const businessLines: string[] = pdf.splitTextToSize(pdfText(report.business.name), right - left);
  pdf.text(businessLines, left, y);
  y += businessLines.length * 5 + 2;
  pdf.setFontSize(10);
  pdf.text(`${report.from} al ${report.to}  |  Moneda: ${report.currency}`, left, y);
  y += 10;

  for (const { label, cents } of reportTotals(report)) {
    pdf.setFillColor(label === "Resultado" ? "#E5EBF6" : "#F4F6FA");
    pdf.rect(left, y - 4, right - left, 8, "F");
    pdf.text(label, left + 2, y + 1);
    pdf.text(money(cents), right - 2, y + 1, { align: "right" });
    y += 8.5;
  }
  y += 6;

  function drawHeader() {
    pdf.setFillColor("#15243C");
    pdf.rect(left, y - 4, right - left, 8, "F");
    pdf.setTextColor("#FFFFFF");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.text("Fecha", left + 2, y + 1);
    pdf.text("Tipo", 45, y + 1);
    pdf.text("Concepto y detalle", 69, y + 1);
    pdf.text("Importe", right - 2, y + 1, { align: "right" });
    pdf.setTextColor("#15243C");
    pdf.setFont("helvetica", "normal");
    y += 8;
  }

  drawHeader();
  if (!report.movements.length) {
    pdf.text("No hay movimientos en el período.", left + 2, y + 1);
  }

  for (const movement of report.movements) {
    const description = [movement.concept, details(movement)].filter(Boolean).join(" · ");
    const lines: string[] = pdf.splitTextToSize(pdfText(description), 84);
    const height = Math.max(7, lines.length * 4 + 3);
    if (y + height > bottom) {
      pdf.addPage();
      y = 20;
      drawHeader();
    }
    pdf.text(movement.date, left + 2, y + 1);
    pdf.text(kindLabel[movement.kind], 45, y + 1);
    pdf.text(lines, 69, y + 1, { lineHeightFactor: 1.25 });
    pdf.text(money(movement.amountCents), right - 2, y + 1, { align: "right" });
    pdf.setDrawColor("#D7DFEB");
    pdf.line(left, y + height - 3, right, y + height - 3);
    y += height;
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page).setFontSize(8);
    pdf.text(`Página ${page} de ${pages}`, right, 285, { align: "right" });
  }
  return pdf;
}
