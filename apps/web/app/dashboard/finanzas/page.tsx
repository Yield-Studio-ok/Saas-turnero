"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, PlusCircle } from "lucide-react";
import {
  AreaChart,
  Area,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GastoModal, type NuevoGastoData } from "@/components/gasto-modal";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";
import {
  businessToday,
  csvForReport,
  details,
  type FinanceReport,
  kindLabel,
  money,
  reportTotals,
} from "@/lib/finance-report";

export default function FinanzasPage() {
  const { user, token } = useAuth();
  const businessId = user?.tenantId;
  const canManage = user?.role === "owner" || user?.role === "superadmin";
  const [from, setFrom] = useState(() => businessToday().slice(0, 7) + "-01");
  const [to, setTo] = useState(businessToday);
  const [data, setData] = useState<{
    key: string;
    report: FinanceReport | null;
    error?: string;
  } | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const periodValid = Boolean(from && to && from <= to);
  const key = JSON.stringify([businessId, user?.uid, from, to, refresh]);
  const current = data?.key === key ? data : null;
  const report = current?.report;
  const loading = Boolean(businessId && token && periodValid && canManage && !current);
  const route = `/businesses/${encodeURIComponent(businessId || "")}/finance`;

  useEffect(() => {
    if (!canManage || !businessId || !token || !periodValid) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ from, to });
    apiFetch<FinanceReport>(`${route}?${query}`, { token, signal: controller.signal }).then(
      (report) => setData({ key, report }),
      (error: Error) => {
        if (!controller.signal.aborted) setData({ key, report: null, error: error.message });
      },
    );
    return () => controller.abort();
  }, [canManage, businessId, token, periodValid, from, to, route, key]);

  const chartData = useMemo(() => {
    const days = new Map<string, { date: string; ingresos: number; egresos: number }>();
    for (const movement of report?.movements ?? []) {
      const row = days.get(movement.date) ?? { date: movement.date, ingresos: 0, egresos: 0 };
      if (movement.kind === "expense") row.egresos += movement.amountCents;
      else row.ingresos += movement.amountCents;
      days.set(movement.date, row);
    }
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [report]);

  async function registerExpense(expense: NuevoGastoData) {
    if (!businessId || !token) throw new Error("No hay un local seleccionado.");
    await apiFetch(`${route}/expenses`, {
      method: "POST",
      token,
      body: JSON.stringify({
        concept: expense.concepto,
        category: expense.categoria,
        amount: expense.monto,
        date: expense.fecha,
        reference: expense.comprobante,
      }),
    });
    setRefresh((n) => n + 1);
  }

  function downloadCsv() {
    if (!report) return;
    const url = URL.createObjectURL(
      new Blob([csvForReport(report)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `finanzas-${report.from}-${report.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadPdf() {
    if (!report || exporting) return;
    setExportError("");
    setExporting(true);
    try {
      const { createFinancePdf } = await import("@/lib/finance-pdf");
      createFinancePdf(report).save(`finanzas-${report.from}-${report.to}.pdf`);
    } catch {
      setExportError("No se pudo generar el PDF. Volvé a intentarlo.");
    } finally {
      setExporting(false);
    }
  }

  if (!canManage)
    return <p role="status">Las finanzas están disponibles para quien administra el local.</p>;

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Finanzas</h1>
          {report && (
            <p className="text-sm opacity-75">
              {report.business.name} · {report.currency}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setExpenseOpen(true)}
            disabled={!businessId || !token}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            <PlusCircle size={16} /> Registrar egreso
          </button>
          <button
            type="button"
            onClick={downloadCsv}
            disabled={!report}
            className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-40"
          >
            <FileSpreadsheet size={16} /> Descargar CSV
          </button>
          <button
            type="button"
            onClick={downloadPdf}
            disabled={!report || exporting}
            className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-40"
          >
            <Download size={16} /> {exporting ? "Generando PDF…" : "Descargar PDF"}
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-3">
        <label className="space-y-1 text-sm">
          <span className="block font-semibold">Desde</span>
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
            className="rounded-lg border bg-transparent p-2"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-semibold">Hasta</span>
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            className="rounded-lg border bg-transparent p-2"
          />
        </label>
      </div>

      {!periodValid && <p role="alert">Elegí un período válido.</p>}
      {loading && <p role="status">Cargando movimientos…</p>}
      {current?.error && <p role="alert">{current.error}</p>}
      {exportError && <p role="alert">{exportError}</p>}
      {!businessId && <p role="status">No hay un local seleccionado.</p>}

      {report && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {reportTotals(report).map(({ label, cents }) => (
              <div key={label} className="min-w-0 rounded-xl border p-3 sm:p-4">
                <dt className="text-sm opacity-75">{label}</dt>
                <dd className="break-words text-lg font-bold sm:text-xl">{money(cents)}</dd>
              </div>
            ))}
          </dl>

          {chartData.length > 0 && (
            <section
              aria-label="Movimientos por día"
              className="min-w-0 space-y-3 rounded-xl border p-3 sm:p-4"
            >
              <h2 className="font-semibold">Movimientos por día</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5)} />
                    <YAxis tickFormatter={(value: number) => String(value / 100)} width={62} />
                    <Tooltip formatter={(value) => `ARS ${money(Number(value))}`} />
                    <Area
                      type="monotone"
                      dataKey="ingresos"
                      name="Ingresos"
                      stroke="#2563eb"
                      fill="#93c5fd"
                    />
                    <Area
                      type="monotone"
                      dataKey="egresos"
                      name="Egresos"
                      stroke="#b91c1c"
                      fill="#fecaca"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <section className="min-w-0 space-y-3 rounded-xl border p-3 sm:p-4">
            <h2 className="font-semibold">Detalle de movimientos</h2>
            {report.movements.length ? (
              <div
                className="overflow-x-auto"
                tabIndex={0}
                role="region"
                aria-label="Detalle de movimientos"
              >
                <table className="w-full text-sm">
                  <thead className="text-left">
                    <tr>
                      <th scope="col" className="p-2">
                        Fecha
                      </th>
                      <th scope="col" className="p-2">
                        Tipo
                      </th>
                      <th scope="col" className="p-2">
                        Concepto
                      </th>
                      <th scope="col" className="p-2 text-right">
                        Importe
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.movements.map((movement) => (
                      <tr key={`${movement.kind}-${movement.id}`} className="border-t">
                        <td className="whitespace-nowrap p-2 align-top">{movement.date}</td>
                        <td className="p-2 align-top">{kindLabel[movement.kind]}</td>
                        <td className="min-w-40 p-2">
                          {movement.concept}
                          {details(movement) && (
                            <span className="block text-xs opacity-75">{details(movement)}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap p-2 text-right align-top tabular-nums">
                          {money(movement.amountCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p role="status">No hay movimientos en el período.</p>
            )}
          </section>
        </>
      )}
      <GastoModal
        isOpen={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        onSave={registerExpense}
      />
    </div>
  );
}
