"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ImageUpload, imageSaveError, uploadProfileImage } from "./image-upload";

const avatarPresets = [
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80",
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&q=80",
  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=256&q=80",
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=256&q=80",
];

export function AccountAvatar() {
  const { token, user, updateAccountProfile } = useAuth();
  const [link, setLink] = useState("");
  const [linkStatus, setLinkStatus] = useState("");
  const [saving, setSaving] = useState(false);
  if (!user || !token) return null;

  const { avatarUrl, email, uid } = user;
  const accessToken = token;

  async function upload(file: File) {
    setSaving(true);
    setLinkStatus("");
    try {
      const profile = await uploadProfileImage<{ avatarUrl: string }>(
        "/me/avatar",
        accessToken,
        file,
      );
      updateAccountProfile(uid, profile);
      setLink("");
    } finally {
      setSaving(false);
    }
  }

  async function saveLink(url: string) {
    setSaving(true);
    setLinkStatus("");
    try {
      const profile = await apiFetch<{ avatarUrl: string }>("/me/profile", {
        method: "PUT",
        token: accessToken,
        body: JSON.stringify({ avatarUrl: url }),
      });
      updateAccountProfile(uid, { avatarUrl: profile.avatarUrl });
      setLink("");
    } catch (error) {
      setLinkStatus(imageSaveError(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-4">
      <h3 className="text-base font-semibold text-gray-800">Foto de tu cuenta</h3>
      <div className="flex flex-wrap items-center gap-5">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="Avatar de cuenta"
            className="h-20 w-20 rounded-full object-cover border border-slate-200"
          />
        ) : (
          <span
            aria-label="Inicial de tu cuenta"
            className="flex h-20 w-20 items-center justify-center rounded-full bg-blue-100 text-2xl font-semibold text-blue-800"
          >
            {email.charAt(0).toUpperCase()}
          </span>
        )}
        <fieldset disabled={saving} className="min-w-0 space-y-2 disabled:opacity-70">
          <ImageUpload label="Subir foto de perfil" onUpload={upload} />
          <p className="text-xs text-slate-600">JPEG, PNG o WebP de hasta 5 MB.</p>
        </fieldset>
      </div>
      <fieldset disabled={saving} className="space-y-2 disabled:opacity-70">
        <legend className="text-sm font-medium text-gray-700">Fotos sugeridas</legend>
        <div className="flex flex-wrap gap-2">
          {avatarPresets.map((preset, index) => (
            <button
              key={preset}
              type="button"
              aria-pressed={avatarUrl === preset}
              onClick={() => void saveLink(preset)}
              className="h-9 w-9 rounded-full overflow-hidden border-2 border-slate-300 aria-pressed:border-blue-600"
            >
              <img
                src={preset}
                alt={`Foto sugerida ${index + 1}`}
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
        <label className="block text-sm font-medium text-gray-700" htmlFor="account-avatar-link">
          Enlace a una foto
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="account-avatar-link"
            type="text"
            inputMode="url"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://ejemplo.com/mi-foto.jpg"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void saveLink(link.trim())}
            disabled={!link.trim()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            Guardar enlace
          </button>
        </div>
        {linkStatus && (
          <p role="alert" className="text-sm text-red-700">
            {linkStatus}
          </p>
        )}
      </fieldset>
    </section>
  );
}
