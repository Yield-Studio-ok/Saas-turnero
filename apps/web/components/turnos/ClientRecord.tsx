"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

type ClientNote = { id: string; text: string; authorName: string | null; createdAt: string };
type ClientRecordData = {
  customerName: string;
  history: {
    id: string;
    date: string;
    startTime: string;
    employee: { name: string };
    service: { name: string };
  }[];
  notes: ClientNote[];
};

const dateForDisplay = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Cordoba",
  dateStyle: "short",
  timeStyle: "short",
});

export function ClientRecord({ appointmentId, token }: { appointmentId: string; token: string }) {
  const route = `/appointments/${encodeURIComponent(appointmentId)}/client-record`;
  const [open, setOpen] = useState(false);
  const [record, setRecord] = useState<ClientRecordData | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    apiFetch<ClientRecordData>(route, { token, signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return;
        setError("");
        setRecord(data);
      },
      (reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message || "No pudimos cargar la ficha.");
      },
    );
    return () => controller.abort();
  }, [open, route, token]);

  async function saveNote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!record || !text.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      const note = await apiFetch<ClientNote>(`${route}/notes`, {
        token,
        method: "POST",
        body: JSON.stringify({ text: text.trim() }),
      });
      setRecord((current) => current && { ...current, notes: [note, ...current.notes] });
      setText("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No pudimos guardar la nota.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-xl border border-slate-200 bg-white p-3"
    >
      <summary className="cursor-pointer font-semibold text-sm text-blue-700">
        Ficha interna
      </summary>
      <div className="mt-3 space-y-4 text-sm">
        {open && !record && !error && <p role="status">Cargando ficha…</p>}
        {error && (
          <p role="alert" className="text-rose-700">
            {error}
          </p>
        )}
        {record && (
          <>
            <section aria-label="Historial de visitas" className="space-y-2">
              <h5 className="font-semibold text-slate-900">Historial de visitas</h5>
              {record.history.length ? (
                <ul className="max-h-40 space-y-2 overflow-y-auto">
                  {record.history.map((visit) => (
                    <li key={visit.id} className="border-t border-slate-200 pt-2 text-slate-700">
                      <strong>{visit.service.name}</strong>
                      <span className="block text-xs">
                        {visit.date} · {visit.startTime} · {visit.employee.name}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-600">Todavía no hay visitas completadas.</p>
              )}
            </section>
            <section aria-label="Notas de trabajo" className="space-y-2">
              <h5 className="font-semibold text-slate-900">Notas de trabajo</h5>
              <form className="space-y-2" onSubmit={saveNote}>
                <label className="block space-y-1">
                  <span className="text-slate-700">Nueva nota interna</span>
                  <textarea
                    className="block w-full rounded-lg border border-slate-300 p-2 text-slate-900"
                    rows={3}
                    maxLength={2000}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    placeholder="Ej. Fórmula de color o técnica utilizada."
                    disabled={saving}
                  />
                </label>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-3 py-2 font-medium text-white disabled:opacity-50"
                  disabled={saving || !text.trim()}
                >
                  {saving ? "Guardando…" : "Guardar nota"}
                </button>
              </form>
              {record.notes.length > 0 && (
                <ul className="max-h-52 space-y-2 overflow-y-auto">
                  {record.notes.map((note) => (
                    <li key={note.id} className="border-t border-slate-200 pt-2">
                      <p className="whitespace-pre-wrap break-words text-slate-800">{note.text}</p>
                      <p className="text-xs text-slate-600">
                        {note.authorName || "Equipo del salón"} ·{" "}
                        {dateForDisplay.format(new Date(note.createdAt))}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </details>
  );
}
