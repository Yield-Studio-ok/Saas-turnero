"use client";

import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

type Slot = { startTime: string; endTime: string };
type ManagedAppointment = Slot & {
  date: string;
  status: string;
  business: { name: string };
  service: { name: string };
  employee: { name: string };
  canManage: boolean;
};

const dateLabel = new Intl.DateTimeFormat("es-AR", { dateStyle: "full", timeZone: "UTC" });
const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function manage<T>(path: string, token: string, data?: object, signal?: AbortSignal) {
  return apiFetch<T>(`/appointment-management/${path}`, {
    method: "POST",
    body: JSON.stringify({ token, ...data }),
    signal,
  });
}

export default function ManageAppointmentPage() {
  const [token, setToken] = useState("");
  const [appointment, setAppointment] = useState<ManagedAppointment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [action, setAction] = useState<"cancel" | "reschedule" | null>(null);
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [slotAttempt, setSlotAttempt] = useState(0);
  const [slots, setSlots] = useState<{ date: string; items: Slot[]; error?: string } | null>(null);

  useEffect(() => {
    const link = window.location.hash.slice(1);
    if (!link) {
      setLoading(false);
      setError("Abrí el enlace de gestión que te envió el local.");
      return;
    }
    const controller = new AbortController();
    setToken(link);
    manage<ManagedAppointment>("details", link, undefined, controller.signal)
      .then(setAppointment)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setError(error instanceof ApiError ? error.message : "No pudimos consultar el turno.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (action !== "reschedule" || !token || !date) return;
    const controller = new AbortController();
    manage<Slot[]>("slots", token, { date }, controller.signal)
      .then((items) => setSlots({ date, items }))
      .catch(() => {
        if (!controller.signal.aborted) {
          setSlots({ date, items: [], error: "No pudimos consultar los horarios." });
        }
      });
    return () => controller.abort();
  }, [action, token, date, slotAttempt]);

  async function save() {
    if (!token || !action || busy || (action === "reschedule" && !slot)) return;
    setBusy(true);
    setError("");
    try {
      const updated = await manage<ManagedAppointment>(
        action,
        token,
        action === "reschedule" ? { date, ...slot } : undefined,
      );
      setAppointment(updated);
      setNotice(action === "cancel" ? "Tu turno fue cancelado." : "Tu turno fue reprogramado.");
      setAction(null);
    } catch (error: unknown) {
      setError(error instanceof ApiError ? error.message : "No se pudo actualizar el turno.");
      if (action === "reschedule") {
        setSlot(null);
        setSlots(null);
        setSlotAttempt((attempt) => attempt + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  const cancelled = /cancel/.test(appointment?.status.toLowerCase() ?? "");
  const currentSlots = slots?.date === date ? slots : null;
  const buttonClass =
    "min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100";
  const submitClass =
    "min-h-11 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50";

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-lg space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
        <h1 className="text-2xl font-bold">Gestionar turno</h1>
        {loading && <p role="status">Consultando tu turno…</p>}
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm font-semibold text-emerald-800">
            {notice}
          </p>
        )}
        {appointment && (
          <>
            <div className="space-y-1 border-b border-slate-200 pb-4">
              <h2 className="text-lg font-semibold">{appointment.business.name}</h2>
              <p>
                {appointment.service.name} con {appointment.employee.name}
              </p>
              <p className="text-slate-600">
                {dateLabel.format(new Date(`${appointment.date}T12:00:00Z`))} a las{" "}
                {appointment.startTime}
              </p>
            </div>
            {!appointment.canManage && !notice && (
              <p>
                {cancelled ? "Este turno fue cancelado." : "Este turno ya no se puede modificar."}
              </p>
            )}
            {appointment.canManage && !action && (
              <div className="flex flex-wrap gap-2">
                <button
                  className={submitClass}
                  type="button"
                  onClick={() => {
                    setNotice("");
                    setDate(appointment.date);
                    setSlot(null);
                    setSlots(null);
                    setAction("reschedule");
                  }}
                >
                  Cambiar fecha u horario
                </button>
                <button
                  className={buttonClass}
                  type="button"
                  onClick={() => {
                    setNotice("");
                    setAction("cancel");
                  }}
                >
                  Cancelar turno
                </button>
              </div>
            )}
            {action === "reschedule" && (
              <section aria-label="Elegir nuevo horario" className="space-y-3">
                <label htmlFor="new-booking-date" className="block text-sm font-semibold">
                  Nueva fecha
                </label>
                <input
                  id="new-booking-date"
                  type="date"
                  min={localDay.format(new Date())}
                  value={date}
                  disabled={busy}
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  onChange={(event) => {
                    setDate(event.target.value);
                    setSlot(null);
                    setSlots(null);
                    setError("");
                  }}
                />
                {date && !currentSlots && <p role="status">Consultando horarios…</p>}
                {currentSlots?.error && (
                  <div className="space-y-2 text-sm">
                    <p>{currentSlots.error}</p>
                    <button
                      className={buttonClass}
                      type="button"
                      onClick={() => {
                        setSlots(null);
                        setSlotAttempt((attempt) => attempt + 1);
                      }}
                    >
                      Reintentar horarios
                    </button>
                  </div>
                )}
                {currentSlots && !currentSlots.error && currentSlots.items.length === 0 && (
                  <p role="status">No hay horarios disponibles para esa fecha.</p>
                )}
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {currentSlots?.items.map((item) => (
                    <button
                      type="button"
                      disabled={busy}
                      key={item.startTime}
                      aria-pressed={slot?.startTime === item.startTime}
                      className={slot?.startTime === item.startTime ? submitClass : buttonClass}
                      onClick={() => setSlot(item)}
                    >
                      {item.startTime}
                    </button>
                  ))}
                </div>
                <button
                  className={submitClass}
                  type="button"
                  disabled={busy || !slot}
                  onClick={() => void save()}
                >
                  {busy ? "Guardando…" : "Confirmar cambio"}
                </button>
              </section>
            )}
            {action === "cancel" && (
              <section aria-label="Confirmar cancelación" className="space-y-3">
                <p>¿Querés cancelar este turno?</p>
                <button
                  className={submitClass}
                  type="button"
                  disabled={busy}
                  onClick={() => void save()}
                >
                  {busy ? "Cancelando…" : "Sí, cancelar turno"}
                </button>
              </section>
            )}
            {action && (
              <button
                className={buttonClass}
                type="button"
                disabled={busy}
                onClick={() => {
                  setAction(null);
                  setError("");
                }}
              >
                Volver sin hacer cambios
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
