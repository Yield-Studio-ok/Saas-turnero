export type FinanceMovement = {
  id: string;
  date: string;
  kind: "service" | "product" | "expense";
  concept: string;
  amountCents: number;
  detail?: string | null;
  paymentMethod?: string | null;
};

export type FinanceReport = {
  business: { id: string; name: string };
  currency: string;
  from: string;
  to: string;
  movements: FinanceMovement[];
  totals: { service: number; product: number; expense: number; result: number };
};

export const kindLabel = { service: "Servicio", product: "Producto", expense: "Egreso" };

export function businessToday() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Argentina/Cordoba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function money(cents: number) {
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function reportTotals(report: FinanceReport) {
  return [
    { label: "Ingresos por servicios", cents: report.totals.service },
    { label: "Ingresos por productos", cents: report.totals.product },
    { label: "Egresos", cents: report.totals.expense },
    { label: "Resultado", cents: report.totals.result },
  ];
}

function paymentName(paymentMethod?: string | null) {
  if (paymentMethod === "cash" || paymentMethod === "efectivo") return "Efectivo";
  if (paymentMethod === "card" || paymentMethod === "tarjeta") return "Tarjeta";
  if (paymentMethod === "transfer" || paymentMethod === "transferencia") return "Transferencia";
  return paymentMethod || "";
}

export function details(movement: FinanceMovement) {
  return [movement.detail, paymentName(movement.paymentMethod)].filter(Boolean).join(" · ");
}

export function csvForReport(report: FinanceReport) {
  const rows = [
    ["Local", report.business.name],
    ["Desde", report.from],
    ["Hasta", report.to],
    ["Moneda", report.currency],
    ...reportTotals(report).map(({ label, cents }) => [label, cents / 100]),
    [],
    ["Fecha", "Tipo", "Concepto", "Detalle", "Importe"],
    ...report.movements.map((movement) => [
      movement.date,
      kindLabel[movement.kind],
      movement.concept,
      details(movement),
      movement.amountCents / 100,
    ]),
  ];
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((value) => {
            if (typeof value === "number") return value.toFixed(2).replace(".", ",");
            const escaped = /^[\s]*[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
            return '"' + escaped.replaceAll('"', '""') + '"';
          })
          .join(";"),
      )
      .join("\r\n")
  );
}
