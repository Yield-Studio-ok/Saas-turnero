"use client";

import { useState, type ChangeEvent } from "react";
import { apiFetch, ApiError } from "@/lib/api";

export function uploadProfileImage<T>(path: string, token: string, file: File) {
  const body = new FormData();
  body.set("image", file);

  return apiFetch<T>(path, { method: "PUT", token, body });
}

export function imageSaveError(error: unknown) {
  if (error instanceof ApiError && error.status === 413) {
    return "La imagen debe pesar hasta 5 MB.";
  }
  return error instanceof ApiError
    ? error.message
    : "No se pudo guardar la imagen. Volvé a intentar.";
}

interface ImageUploadProps {
  label: string;
  onUpload: (file: File) => Promise<unknown>;
  onRemove?: () => Promise<unknown>;
}

export function ImageUpload({ label, onUpload, onRemove }: ImageUploadProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function save(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      await action();
      setMessage(success);
    } catch (error) {
      setFailed(true);
      setMessage(imageSaveError(error));
    } finally {
      setBusy(false);
    }
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) void save(() => onUpload(file), "Imagen guardada.");
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-gray-700">
        {label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleChange}
          disabled={busy}
          className="mt-1 block w-full max-w-full text-sm text-slate-600 file:mr-2 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-800 disabled:opacity-50"
        />
      </label>
      {onRemove && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(onRemove, "Imagen eliminada.")}
          className="text-sm font-medium text-red-700 underline disabled:opacity-50"
        >
          Quitar imagen
        </button>
      )}
      {busy && (
        <p role="status" className="text-xs text-slate-600">
          Guardando imagen…
        </p>
      )}
      {message && (
        <p
          role={failed ? "alert" : "status"}
          className={failed ? "text-sm text-red-700" : "text-xs text-green-700"}
        >
          {message}
        </p>
      )}
    </div>
  );
}
