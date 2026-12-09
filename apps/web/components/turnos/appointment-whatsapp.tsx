import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export function AppointmentWhatsApp({
  appointmentId,
  token,
}: {
  appointmentId: string;
  token: string;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function prepare() {
    setBusy(true);
    setError("");
    try {
      const draft = await apiFetch<{ token: string; phone: string; message: string }>(
        `/appointment-management/${encodeURIComponent(appointmentId)}/whatsapp`,
        { method: "POST", token },
      );
      const link = new URL("/gestionar-turno", window.location.origin);
      link.hash = draft.token;
      const message = `${draft.message}\nGestioná tu turno: ${link.href}`;
      setUrl(`https://wa.me/${draft.phone}?text=${encodeURIComponent(message)}`);
    } catch (cause: unknown) {
      setError(cause instanceof ApiError ? cause.message : "No pudimos preparar el mensaje.");
    } finally {
      setBusy(false);
    }
  }

  const style =
    "inline-flex min-h-10 items-center justify-center rounded-lg border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-800 hover:bg-green-100 disabled:opacity-50";
  return (
    <div className="ph-no-capture min-w-0 flex-1">
      {url ? (
        <a className={style} href={url} target="_blank" rel="noopener noreferrer">
          Abrir WhatsApp
        </a>
      ) : (
        <button type="button" className={style} disabled={busy} onClick={() => void prepare()}>
          {busy ? "Preparando…" : "Preparar WhatsApp"}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-1 text-xs text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
