"use client";

import React, { useState, useEffect } from "react";
import { type ExtendedUser, useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";
import { Check, Shield, Sparkles, Palette, Crown, Lock } from "lucide-react";
import { hasPlanAccess } from "@/lib/plan-utils";

import {
  bookingAccentStyle,
  bookingThemeForDisplay,
  DEFAULT_BOOKING_THEME,
  type BookingTheme,
} from "@/lib/business-branding";
import { AccountAvatar } from "@/components/profile/account-avatar";
import {
  BusinessMediaSlot,
  businessMediaSrc,
  type BusinessMedia,
} from "@/components/profile/business-media-manager";

const bannerPresets = [
  "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?auto=format&fit=crop&w=1200&q=80",
  "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=1200&q=80",
];

const colorOptions = [
  { name: "Azul Real", hex: "#2563eb", bgClass: "bg-blue-600" },
  { name: "Esmeralda", hex: "#10b981", bgClass: "bg-emerald-600" },
  { name: "Púrpura VIP", hex: "#8b5cf6", bgClass: "bg-purple-600" },
  { name: "Ámbar Cálido", hex: "#f59e0b", bgClass: "bg-amber-500" },
  { name: "Rosa Glam", hex: "#ec4899", bgClass: "bg-pink-500" },
  { name: "Slate Dark", hex: "#0f172a", bgClass: "bg-slate-900" },
];

function EmpleadoPerfil({ user, token }: { user: ExtendedUser; token: string }) {
  const { updateAccountProfile } = useAuth();
  const [nombre, setNombre] = useState(user.name || "");
  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    setToastMessage(null);
    try {
      const profile = await apiFetch<ExtendedUser>("/me/profile", {
        method: "PUT",
        token,
        body: JSON.stringify({ name: nombre.trim() }),
      });
      updateAccountProfile(user.uid, { name: profile.name });
      setToastMessage("Perfil actualizado.");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "No se pudo guardar el perfil.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl min-w-0 bg-white p-4 sm:p-8 rounded-2xl shadow-sm border border-gray-200">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Mi Perfil</h2>
          <p className="text-gray-600 text-sm mt-1">Administra tu nombre y la foto de tu cuenta.</p>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-700 rounded-full border border-blue-200 text-xs font-semibold">
          <Shield aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Empleado</span>
        </div>
      </div>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="mb-6 p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm font-medium flex items-center gap-2"
        >
          <Check aria-hidden="true" className="w-5 h-5 text-green-600 shrink-0" />
          {toastMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <AccountAvatar />
        {formError && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {formError}
          </p>
        )}

        {/* Public Name */}
        <div>
          <label
            htmlFor="employee-profile-name"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            Nombre
          </label>
          <input
            id="employee-profile-name"
            type="text"
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
            placeholder="Tu nombre completo"
          />
        </div>

        {/* Read-only Email */}
        <div>
          <label
            htmlFor="employee-profile-email"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            Correo Electrónico (Cuenta)
          </label>
          <input
            id="employee-profile-email"
            type="email"
            disabled
            value={user?.email || "empleado@turnero.com"}
            className="w-full border border-gray-200 bg-gray-50 rounded-xl px-3.5 py-2.5 text-sm text-gray-600 cursor-not-allowed"
          />
          <p className="text-xs text-gray-600 mt-1">
            El correo de acceso es gestionado por la administración del negocio.
          </p>
        </div>

        <div className="pt-4 border-t flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
          >
            {saving ? "Guardando..." : "Guardar Perfil"}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ManagedBusinessProfile {
  id: string;
  name: string;
  description?: string;
  phone?: string;
  address?: string;
  openingTime?: string;
  closingTime?: string;
  plan: string;
  bookingTheme?: Partial<BookingTheme>;
  media: BusinessMedia[];
}

export default function PerfilLocalPage() {
  const { user, token } = useAuth();
  if (!user || !token) return null;
  if (user.role === "employee") return <EmpleadoPerfil key={user.uid} user={user} token={token} />;
  return <PerfilNegocio key={user.uid} user={user} token={token} />;
}

function PerfilNegocio({ user, token }: { user: ExtendedUser; token: string }) {
  const [business, setBusiness] = useState<ManagedBusinessProfile | null>(null);
  const [formData, setFormData] = useState({
    nombre: "",
    descripcion: "",
    telefono: "",
    direccion: "",
    apertura: "09:00",
    cierre: "20:00",
  });
  const [bookingTheme, setBookingTheme] = useState(DEFAULT_BOOKING_THEME);
  const [media, setMedia] = useState<BusinessMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState("");

  const businessId = business?.id;
  const canCustomizeAdvanced = hasPlanAccess(business?.plan ?? user.plan, "pro", user.role);
  const directLink =
    businessId && typeof window !== "undefined"
      ? `${window.location.origin}/book/${businessId}`
      : "";
  const webhookUrl = "https://api.saas-turnero.com/webhooks/reserve";

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFormError("");
    apiFetch<ManagedBusinessProfile>("/businesses/my-profile", { token, signal: controller.signal })
      .then((profile) => {
        if (controller.signal.aborted) return;
        setBusiness(profile);
        setMedia(profile.media);
        const { primaryColor, backgroundColor } = bookingThemeForDisplay(profile.bookingTheme);
        setBookingTheme({
          ...DEFAULT_BOOKING_THEME,
          ...profile.bookingTheme,
          primaryColor,
          backgroundColor,
        });
        setFormData({
          nombre: profile.name,
          descripcion: profile.description ?? "",
          telefono: profile.phone ?? "",
          direccion: profile.address ?? "",
          apertura: profile.openingTime ?? "09:00",
          cierre: profile.closingTime ?? "20:00",
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setFormError(
            error instanceof Error ? error.message : "No pudimos cargar el perfil del negocio.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, profileAttempt]);

  const logo = media.find((image) => image.kind === "LOGO");
  const cover = media.find((image) => image.kind === "COVER");
  const gallery = media
    .filter((image) => image.kind === "GALLERY")
    .toSorted((a, b) => a.position - b.position);
  const nextGalleryPosition = [1, 2, 3, 4, 5, 6].find(
    (position) => !gallery.some((image) => image.position === position),
  );
  const logoSrc = logo ? businessMediaSrc(logo) : bookingTheme.logoUrl;
  const coverSrc = cover ? businessMediaSrc(cover) : bookingTheme.bannerUrl;

  function updateMedia(kind: BusinessMedia["kind"], position: number, image?: BusinessMedia) {
    setMedia((current) => {
      const remaining = current.filter(
        (entry) => entry.kind !== kind || entry.position !== position,
      );
      return image ? [...remaining, image] : remaining;
    });
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    setToastMessage(null);
    try {
      await apiFetch("/businesses/my-profile", {
        method: "PUT",
        token,
        body: JSON.stringify({
          name: formData.nombre.trim(),
          description: formData.descripcion,
          phone: formData.telefono,
          address: formData.direccion,
          openingTime: formData.apertura || null,
          closingTime: formData.cierre || null,
          bookingTheme: {
            logoUrl: bookingTheme.logoUrl || undefined,
            bannerUrl: bookingTheme.bannerUrl || undefined,
            ...(canCustomizeAdvanced && {
              slogan: bookingTheme.slogan,
              themeMode: bookingTheme.themeMode,
              primaryColor: bookingTheme.primaryColor,
              backgroundColor: bookingTheme.backgroundColor,
            }),
          },
        }),
      });
      setToastMessage("Perfil y estética de reservas actualizados.");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "No se pudo guardar el negocio.");
    } finally {
      setSaving(false);
    }
  };

  const copyToClipboard = async (value: string, successMessage: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setFormError("");
      setToastMessage(successMessage);
      setTimeout(() => setToastMessage(null), 2500);
    } catch {
      setFormError("No pudimos copiar el enlace. Copialo manualmente desde el campo.");
    }
  };

  if (loading) {
    return (
      <div role="status" className="p-8 text-sm font-medium text-gray-600">
        Cargando perfil del local...
      </div>
    );
  }

  if (!business) {
    return (
      <div className="max-w-4xl space-y-4">
        <AccountAvatar />
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p className="font-medium">{formError || "No pudimos cargar los datos del negocio."}</p>
          <button
            type="button"
            onClick={() => setProfileAttempt((attempt) => attempt + 1)}
            className="min-h-10 cursor-pointer rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-800 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl min-w-0 bg-white p-4 sm:p-8 rounded-2xl shadow-sm border border-gray-200">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b pb-5">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Perfil del Local & Marca</h2>
          <p className="text-gray-600 mt-1 text-sm">
            Administra la identidad del negocio, foto de tu cuenta y la estética visual de tu página
            pública de reservas.
          </p>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-200 text-xs font-semibold">
          <Shield aria-hidden="true" className="w-3.5 h-3.5" />
          <span>{user?.role === "superadmin" ? "Superadmin" : "Dueño del Negocio"}</span>
        </div>
      </div>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="mb-6 p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm font-medium flex items-center gap-2"
        >
          <Check aria-hidden="true" className="w-5 h-5 text-green-600 shrink-0" />
          {toastMessage}
        </div>
      )}

      <form className="space-y-8 text-gray-900" onSubmit={handleSubmit}>
        <AccountAvatar />
        {formError && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {formError}
          </p>
        )}

        {/* INFORMACIÓN BÁSICA DEL LOCAL */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-gray-800 border-b pb-2">
              Información Básica
            </h3>
            <div>
              <label
                htmlFor="business-name"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Nombre Comercial
              </label>
              <input
                id="business-name"
                type="text"
                name="nombre"
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                value={formData.nombre}
                onChange={handleChange}
              />
            </div>
            <div>
              <label
                htmlFor="business-description"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Descripción corta
              </label>
              <textarea
                id="business-description"
                name="descripcion"
                rows={3}
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                value={formData.descripcion}
                onChange={handleChange}
              />
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-base font-semibold text-gray-800 border-b pb-2">
              Contacto y Ubicación
            </h3>
            <div>
              <label
                htmlFor="business-phone"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Teléfono Público
              </label>
              <input
                id="business-phone"
                type="tel"
                name="telefono"
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                value={formData.telefono}
                onChange={handleChange}
              />
            </div>
            <div>
              <label
                htmlFor="business-address"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Dirección
              </label>
              <input
                id="business-address"
                type="text"
                name="direccion"
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                value={formData.direccion}
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        {/* HORARIOS DE ATENCIÓN */}
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-gray-800 border-b pb-2">
            Horarios de Atención
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="business-opening-time"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Hora de Apertura
              </label>
              <input
                id="business-opening-time"
                type="time"
                name="apertura"
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                value={formData.apertura}
                onChange={handleChange}
              />
            </div>
            <div>
              <label
                htmlFor="business-closing-time"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Hora de Cierre
              </label>
              <input
                id="business-closing-time"
                type="time"
                name="cierre"
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                value={formData.cierre}
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        {/* SECCIÓN TURN-126: Personalización Estética de la Página de Reservas (Booking) */}
        <div className="space-y-5 pt-2 border-t">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <Palette aria-hidden="true" className="w-5 h-5 shrink-0 text-indigo-600" />
                Personalización Estética de la Página de Reservas
              </h3>
              <p className="text-sm text-gray-600 mt-0.5">
                Modifica cómo verán tus clientes la pantalla al elegir y reservar sus servicios.
              </p>
            </div>
            {canCustomizeAdvanced ? (
              <span className="flex shrink-0 items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-800 rounded-full border border-amber-200 text-xs font-semibold">
                <Crown aria-hidden="true" className="w-3.5 h-3.5 text-amber-600" />
                Plan PRO Activo
              </span>
            ) : (
              <span className="flex shrink-0 items-center gap-1.5 px-3 py-1 bg-slate-100 text-slate-700 rounded-full border border-slate-200 text-xs font-medium">
                Personalización Básica
              </span>
            )}
          </div>

          {/* Opciones Básicas: Logo y Banner de Fondo */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 bg-slate-50/60 p-4 sm:p-5 rounded-2xl border border-slate-200">
            <div>
              <label
                htmlFor="booking-logo-url"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Logotipo del Negocio (URL)
              </label>
              <div className="flex items-center gap-3">
                <img
                  src={logoSrc}
                  alt="Logotipo del negocio"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-300 shrink-0"
                />
                <input
                  id="booking-logo-url"
                  type="url"
                  placeholder="https://ejemplo.com/logo.png"
                  value={bookingTheme.logoUrl}
                  onChange={(e) =>
                    setBookingTheme((prev) => ({ ...prev, logoUrl: e.target.value }))
                  }
                  className="min-w-0 w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div className="mt-3">
                <BusinessMediaSlot
                  kind="LOGO"
                  position={1}
                  label="Subir logotipo"
                  media={logo}
                  token={token}
                  update={updateMedia}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="booking-banner-url"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Banner de Portada (Foto de Encabezado)
              </label>
              <div className="space-y-2">
                <input
                  id="booking-banner-url"
                  type="url"
                  placeholder="https://ejemplo.com/banner.jpg"
                  value={bookingTheme.bannerUrl}
                  onChange={(e) =>
                    setBookingTheme((prev) => ({ ...prev, bannerUrl: e.target.value }))
                  }
                  className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                <div className="flex flex-wrap gap-2">
                  {bannerPresets.map((preset, idx) => {
                    const isSelected = bookingTheme.bannerUrl === preset;
                    return (
                      <button
                        key={idx}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`Seleccionar portada sugerida ${idx + 1}`}
                        onClick={() => setBookingTheme((prev) => ({ ...prev, bannerUrl: preset }))}
                        className={`h-11 w-16 rounded-lg overflow-hidden border-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 ${
                          isSelected
                            ? "border-blue-600 ring-2 ring-blue-500/20"
                            : "border-gray-300 hover:border-gray-500"
                        }`}
                      >
                        <img
                          src={preset}
                          alt={`Portada sugerida ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
                <BusinessMediaSlot
                  kind="COVER"
                  position={1}
                  label="Subir portada"
                  media={cover}
                  token={token}
                  update={updateMedia}
                />
              </div>
            </div>
          </div>

          <section className="overflow-hidden space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
            <h4 className="text-sm font-semibold text-gray-800">Galería del local</h4>
            <p className="text-xs text-slate-600">
              Subí hasta 6 fotos en JPEG, PNG o WebP de hasta 5 MB cada una. Las imágenes se
              publican al guardarse.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {gallery.map((image) => (
                <div key={image.position} className="min-w-0 space-y-2 overflow-hidden">
                  <img
                    src={businessMediaSrc(image)}
                    alt={`Foto ${image.position} de la galería`}
                    className="aspect-video w-full rounded-xl object-cover"
                  />
                  <BusinessMediaSlot
                    kind="GALLERY"
                    position={image.position}
                    label={`Reemplazar foto ${image.position} de la galería`}
                    media={image}
                    token={token}
                    update={updateMedia}
                  />
                </div>
              ))}
            </div>
            {nextGalleryPosition != null && (
              <BusinessMediaSlot
                key={nextGalleryPosition}
                kind="GALLERY"
                position={nextGalleryPosition}
                label="Agregar foto a la galería"
                token={token}
                update={updateMedia}
              />
            )}
          </section>

          {/* Opciones Avanzadas (Gated por Plan PRO/PREMIUM) */}
          <div
            className={`p-4 sm:p-5 rounded-2xl border transition ${
              canCustomizeAdvanced
                ? "bg-slate-50/60 border-slate-200"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                  <Sparkles aria-hidden="true" className="w-4 h-4 shrink-0 text-amber-600" />
                  Personalización Avanzada de Marca
                </h4>
                <p className="text-xs text-gray-600 mt-0.5">
                  Personalizá el fondo, el acento y el estilo de la reserva pública.
                </p>
              </div>
              {!canCustomizeAdvanced && (
                <div className="flex shrink-0 items-center gap-1.5 px-3 py-1 bg-amber-100 text-amber-900 rounded-full text-xs font-semibold border border-amber-300">
                  <Lock aria-hidden="true" className="w-3.5 h-3.5 text-amber-700" />
                  Desbloquea con Plan PRO
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Eslogan comercial */}
              <div>
                <label
                  htmlFor="booking-slogan"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Eslogan o Mensaje de Bienvenida
                </label>
                <input
                  id="booking-slogan"
                  type="text"
                  disabled={!canCustomizeAdvanced}
                  value={bookingTheme.slogan}
                  onChange={(e) => setBookingTheme((prev) => ({ ...prev, slogan: e.target.value }))}
                  placeholder="Ej: Cortes de alta precisión y estilo inigualable."
                  className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:text-gray-600 disabled:cursor-not-allowed"
                />
              </div>

              {/* Tema visual (Claro / Oscuro) */}
              <div>
                <p
                  id="booking-theme-mode-label"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Tema Visual de la Página
                </p>
                <div
                  role="group"
                  aria-labelledby="booking-theme-mode-label"
                  className="flex flex-wrap gap-3"
                >
                  <button
                    type="button"
                    aria-pressed={bookingTheme.themeMode === "light"}
                    disabled={!canCustomizeAdvanced}
                    onClick={() => setBookingTheme((prev) => ({ ...prev, themeMode: "light" }))}
                    className={`min-h-11 flex-1 py-2 px-3 rounded-xl border text-xs font-medium transition flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      bookingTheme.themeMode === "light"
                        ? "border-blue-600 bg-blue-50 text-blue-700 font-semibold"
                        : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                    } disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600`}
                  >
                    ☀️ Modo Claro
                  </button>
                  <button
                    type="button"
                    aria-pressed={bookingTheme.themeMode === "dark"}
                    disabled={!canCustomizeAdvanced}
                    onClick={() => setBookingTheme((prev) => ({ ...prev, themeMode: "dark" }))}
                    className={`min-h-11 flex-1 py-2 px-3 rounded-xl border text-xs font-medium transition flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      bookingTheme.themeMode === "dark"
                        ? "border-blue-600 bg-slate-900 text-white font-semibold"
                        : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                    } disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600`}
                  >
                    🌙 Modo Oscuro Elegante
                  </button>
                </div>
              </div>

              {/* Selector de Color de Acento */}
              <div className="md:col-span-2">
                <h5
                  id="booking-accent-label"
                  className="mb-1.5 text-xs font-semibold text-gray-700"
                >
                  Color de acento
                </h5>
                <div
                  role="group"
                  aria-labelledby="booking-accent-label"
                  className="flex flex-wrap items-center gap-2.5"
                >
                  {colorOptions.map((c) => {
                    const isSelected = bookingTheme.primaryColor === c.hex;
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={!canCustomizeAdvanced}
                        onClick={() =>
                          setBookingTheme((prev) => ({ ...prev, primaryColor: c.hex }))
                        }
                        className={`min-h-10 flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                          isSelected
                            ? "border-gray-900 ring-2 ring-gray-900/10 bg-white shadow-xs"
                            : "border-gray-300 bg-white hover:border-gray-400"
                        } disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-3.5 h-3.5 rounded-full ${c.bgClass}`}
                        />
                        <span>{c.name}</span>
                      </button>
                    );
                  })}
                  <div className="flex items-center gap-2 sm:ml-auto">
                    <label
                      htmlFor="booking-accent-custom"
                      className="text-xs font-semibold text-gray-700"
                    >
                      Personalizado:
                    </label>
                    <input
                      id="booking-accent-custom"
                      type="color"
                      disabled={!canCustomizeAdvanced}
                      value={bookingTheme.primaryColor}
                      onChange={(e) =>
                        setBookingTheme((prev) => ({ ...prev, primaryColor: e.target.value }))
                      }
                      className="size-11 cursor-pointer rounded-lg border border-gray-300 bg-white p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:col-span-2">
                <label htmlFor="booking-background" className="text-xs font-semibold text-gray-700">
                  Fondo de la reserva
                </label>
                <input
                  id="booking-background"
                  type="color"
                  disabled={!canCustomizeAdvanced}
                  value={
                    bookingTheme.backgroundColor ??
                    (bookingTheme.themeMode === "dark" ? "#020617" : "#f1f5f9")
                  }
                  onChange={(event) =>
                    setBookingTheme((prev) => ({ ...prev, backgroundColor: event.target.value }))
                  }
                  className="size-11 cursor-pointer rounded-lg border border-gray-300 bg-white p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={!canCustomizeAdvanced}
                  onClick={() =>
                    setBookingTheme((prev) => ({
                      ...prev,
                      primaryColor: DEFAULT_BOOKING_THEME.primaryColor,
                      backgroundColor: DEFAULT_BOOKING_THEME.backgroundColor,
                    }))
                  }
                  className="min-h-11 cursor-pointer rounded-lg px-2 text-xs font-semibold text-slate-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:text-slate-500"
                >
                  Restaurar colores predeterminados
                </button>
              </div>
            </div>
          </div>

          {/* Vista Previa en Vivo (Live Preview) */}
          <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50">
            <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider block mb-3 break-all">
              Vista Previa de tu Portada en /book/{businessId}
            </span>
            <div
              data-dashboard-theme-isolate="true"
              style={{
                colorScheme: bookingTheme.themeMode === "dark" ? "dark" : "light",
                backgroundColor: bookingTheme.backgroundColor ?? undefined,
              }}
              className={`rounded-xl p-3 ${bookingTheme.themeMode === "dark" ? "bg-slate-950" : "bg-slate-100"}`}
            >
              <div
                className={`rounded-xl overflow-hidden border shadow-sm transition ${
                  bookingTheme.themeMode === "dark"
                    ? "bg-slate-900 text-white border-slate-800"
                    : "bg-white text-slate-900 border-slate-200"
                }`}
              >
                <div className="h-28 relative overflow-hidden bg-slate-800">
                  <img
                    src={coverSrc}
                    alt="Portada del negocio"
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                </div>
                <div className="p-4 pt-0 relative flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4">
                  <img
                    src={logoSrc}
                    alt="Logotipo del negocio"
                    className="w-16 h-16 shrink-0 rounded-2xl object-cover border-3 border-white shadow-md -mt-8 relative z-10 bg-white"
                  />
                  <div className="min-w-0 flex-1 sm:pt-2">
                    <h4 className="font-bold text-base leading-tight break-words">
                      {formData.nombre || "Mi Local"}
                    </h4>
                    <p
                      className={`mt-0.5 line-clamp-2 text-xs ${bookingTheme.themeMode === "dark" ? "text-slate-300" : "text-gray-600"}`}
                    >
                      {bookingTheme.slogan || "Servicios profesionales y atención personalizada."}
                    </p>
                  </div>
                  <div className="sm:pt-2 shrink-0">
                    <span
                      aria-hidden="true"
                      style={bookingAccentStyle(bookingTheme.primaryColor).fill}
                      className="inline-block px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs"
                    >
                      Reservar Turno
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* INTEGRACIONES INSTAGRAM Y GOOGLE RESERVE */}
        <div className="space-y-4 pt-4 border-t">
          <h3 className="text-base font-semibold text-gray-800 border-b pb-2">
            Integraciones (Instagram / Google Reserve)
          </h3>
          <p className="text-sm text-gray-600">
            Copia estos enlaces para integrarlos en tus redes sociales o en Google Reserve.
          </p>
          <div className="grid grid-cols-1 gap-5">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <label
                  htmlFor="booking-direct-link"
                  className="block text-sm font-medium text-gray-700"
                >
                  Link Directo de Reserva (Instagram / Bio)
                </label>
              </div>
              <div className="flex">
                <input
                  id="booking-direct-link"
                  type="text"
                  readOnly
                  className="min-w-0 flex-1 border border-gray-300 rounded-l-xl px-3.5 py-2.5 bg-gray-50 text-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={directLink}
                />
                <button
                  type="button"
                  disabled={!directLink}
                  onClick={() =>
                    void copyToClipboard(directLink, "Enlace de Instagram copiado al portapapeles.")
                  }
                  className="shrink-0 min-h-11 px-4 sm:px-5 py-2.5 border border-l-0 border-gray-300 rounded-r-xl bg-gray-100 text-gray-800 hover:bg-gray-200 text-sm font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:text-gray-500"
                >
                  Copiar
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2 mb-1">
                <label
                  htmlFor="booking-webhook-url"
                  className="block text-sm font-medium text-gray-700"
                >
                  Webhook URL (Google Reserve / Otros Sistemas)
                </label>
              </div>
              <div className="flex">
                <input
                  id="booking-webhook-url"
                  type="text"
                  readOnly
                  className="min-w-0 flex-1 border border-gray-300 rounded-l-xl px-3.5 py-2.5 bg-gray-50 text-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={webhookUrl}
                />
                <button
                  type="button"
                  onClick={() =>
                    void copyToClipboard(
                      webhookUrl,
                      "Webhook de Google Reserve copiado al portapapeles.",
                    )
                  }
                  className="shrink-0 min-h-11 px-4 sm:px-5 py-2.5 border border-l-0 border-gray-300 rounded-r-xl bg-gray-100 text-gray-800 hover:bg-gray-200 text-sm font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  Copiar
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 flex justify-end gap-3 border-t">
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
          >
            {saving ? "Guardando..." : "Guardar Cambios"}
          </button>
        </div>
      </form>
    </div>
  );
}
