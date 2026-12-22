"use client";

import React, { useEffect, useState } from "react";
import AlertDialog from "@/components/ui/AlertDialog";
import { Star } from "lucide-react";
import { paymentLabel, salonAppointmentEnded, salonPaymentMethods } from "@/lib/salon-payment";
import { ClientRecord } from "./ClientRecord";
import { useAuth } from "@/lib/auth-context";
import { calculateEndTime } from "@/lib/appointments-service";
import { apiFetch } from "@/lib/api";
import { AppointmentWhatsApp } from "./appointment-whatsapp";

export interface CustomerReputation {
  averageRating: number;
  totalRatings: number;
  punctualityStats: { a_tiempo: number; tarde: number; no_asistio: number };
}

export interface ClienteInfo {
  nombre: string;
  telefono?: string;
  email?: string;
  notas?: string;
  historialTurnos?: number;
}

export interface Turno {
  id: number | string;
  empleadoId: number | string;
  empleadoNombre?: string;
  horaInicio: number;
  duracion: number;
  cliente: string | ClienteInfo;
  servicio: string;
  redeemedRewardName?: string | null;
  redeemedPoints?: number;
  precio?: number;
  estado?: "confirmado" | "pendiente" | "completado" | "cancelado";
  metodoPago?: string;
  expectedPaymentMethod?: string | null;
  actualPaymentMethod?: string | null;
  endTime?: string;
  fecha?: string;
  notas?: string;
}

interface TurnoDetalleModalProps {
  turno: Turno | null;
  onClose: () => void;
  onCancelTurno?: (turnoId: number | string) => void | Promise<void>;
  onRescheduled?: () => void;
  onCompleteTurno?: (
    turnoId: number | string,
    data: { paidAmount: number; tip?: number; actualPaymentMethod: string },
  ) => void | Promise<void>;
}

export function formatHoraDecimal(horaDecimal: number): string {
  const horas = Math.floor(horaDecimal);
  const minutos = Math.round((horaDecimal % 1) * 60);
  return `${horas.toString().padStart(2, "0")}:${minutos.toString().padStart(2, "0")}`;
}

export function formatRangoHorario(horaInicio: number, duracion: number): string {
  const horaFin = horaInicio + duracion;
  const duracionMinutos = Math.round(duracion * 60);
  return `${formatHoraDecimal(horaInicio)} - ${formatHoraDecimal(horaFin)} (${duracionMinutos} min)`;
}

export function getClienteDatos(cliente: string | ClienteInfo): ClienteInfo {
  if (typeof cliente === "string") {
    return {
      nombre: cliente,
      telefono: "+54 9 11 5555-1234",
      email: `${cliente.toLowerCase().replace(/\s+/g, ".")}@example.com`,
    };
  }
  return cliente;
}

export default function TurnoDetalleModal({
  turno,
  onClose,
  onCancelTurno,
  onCompleteTurno,
  onRescheduled,
}: TurnoDetalleModalProps) {
  const { token, user } = useAuth();
  const [rescheduling, setRescheduling] = useState(false);
  const [rescheduleError, setRescheduleError] = useState("");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isCompleteOpen, setIsCompleteOpen] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [paidAmount, setPaidAmount] = useState<string>("");
  const [actualPaymentMethod, setActualPaymentMethod] = useState("efectivo");
  const [completionError, setCompletionError] = useState("");
  const [tip, setTip] = useState<string>("");
  const [isCancelling, setIsCancelling] = useState(false);

  const [customerReputation, setCustomerReputation] = useState<CustomerReputation | null>(null);
  const [customerRating, setCustomerRating] = useState<number>(5);
  const [punctuality, setPunctuality] = useState<string>("a_tiempo");
  const [ratingComment, setRatingComment] = useState<string>("");

  // Cerrar al presionar la tecla Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isConfirmOpen) {
          setIsConfirmOpen(false);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isConfirmOpen, onClose]);

  // Resetear estados y cargar reputación al cambiar de turno
  useEffect(() => {
    setIsConfirmOpen(false);
    setRescheduleError("");
    setIsCancelling(false);
    setCustomerRating(5);
    setPunctuality("a_tiempo");
    setRatingComment("");

    if (!turno) return;
    const clientData = getClienteDatos(turno.cliente);
    const query = new URLSearchParams();
    if (clientData.email) query.set("email", clientData.email);
    if (clientData.telefono) query.set("phone", clientData.telefono);

    if (query.toString()) {
      apiFetch<CustomerReputation>(`/reviews/customer?${query.toString()}`)
        .then((data) => setCustomerReputation(data))
        .catch((err) => console.error("Error fetching reputation:", err));
    } else {
      setCustomerReputation(null);
    }
  }, [turno]);

  if (!turno) return null;

  const cliente = getClienteDatos(turno.cliente);
  const estado = turno.estado || "confirmado";
  const fechaTexto = turno.fecha || "Hoy, 11 de Septiembre 2026";
  const rangoHorario = formatRangoHorario(turno.horaInicio, turno.duracion);

  const handleConfirmCancel = async () => {
    if (!onCancelTurno || !turno) return;
    try {
      setIsCancelling(true);
      await Promise.resolve(onCancelTurno(turno.id));
      setIsConfirmOpen(false);
    } catch (error) {
      console.error("Error al cancelar el turno:", error);
    } finally {
      setIsCancelling(false);
    }
  };

  const handleConfirmComplete = async () => {
    if (!onCompleteTurno || !turno) return;
    try {
      setIsCompleting(true);
      setCompletionError("");
      if (
        paidAmount.trim() === "" ||
        !Number.isFinite(Number(paidAmount)) ||
        Number(paidAmount) < 0 ||
        (tip !== "" && (!Number.isFinite(Number(tip)) || Number(tip) < 0))
      ) {
        throw new Error("Ingresá un monto cobrado válido.");
      }
      await onCompleteTurno(turno.id, {
        paidAmount: Number(paidAmount),
        tip: tip === "" ? undefined : Number(tip),
        actualPaymentMethod,
      });

      // Enviar reseña/calificación del cliente a la base de datos
      try {
        const clientData = getClienteDatos(turno.cliente);
        await apiFetch("/reviews/customer", {
          method: "POST",
          token: token || undefined,
          body: JSON.stringify({
            businessId: user?.tenantId,
            employeeId: turno.empleadoId?.toString(),
            customerName: clientData.nombre,
            customerEmail: clientData.email,
            customerPhone: clientData.telefono,
            rating: customerRating,
            punctuality,
            comment: ratingComment.trim() || undefined,
            appointmentId: turno.id.toString(),
          }),
        });
      } catch (rateErr) {
        console.error("Error rating customer:", rateErr);
      }

      setIsCompleteOpen(false);
    } catch (error) {
      setCompletionError(error instanceof Error ? error.message : "No se pudo completar el turno.");
    } finally {
      setIsCompleting(false);
    }
  };

  // Iniciales para el avatar
  const iniciales = cliente.nombre
    .split(" ")
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const estadoBadgeConfig = {
    confirmado: {
      label: "Confirmado",
      badgeClass: "bg-green-100 text-green-800 border-green-200",
      dotClass: "bg-green-500",
    },
    pendiente: {
      label: "Pendiente",
      badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
      dotClass: "bg-amber-500",
    },
    completado: {
      label: "Completado",
      badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
      dotClass: "bg-blue-500",
    },
    cancelado: {
      label: "Cancelado",
      badgeClass: "bg-red-100 text-red-800 border-red-200",
      dotClass: "bg-red-500",
    },
  }[estado];

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-turno-titulo"
      >
        <div
          className="bg-white rounded-xl shadow-2xl max-w-lg w-full overflow-hidden border border-gray-100 transition-all transform flex flex-col max-h-[calc(100dvh-2rem)]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Cabecera del Modal */}
          <div className="px-4 sm:px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2 bg-gray-50/70 shrink-0">
            <div className="min-w-0 flex items-center gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id="modal-turno-titulo" className="text-lg font-bold text-gray-900">
                    Detalle del Turno
                  </h3>
                  <span className="max-w-[7rem] truncate text-xs font-semibold px-2 py-0.5 rounded bg-gray-200 text-gray-700">
                    #{turno.id}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{fechaTexto}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${estadoBadgeConfig.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${estadoBadgeConfig.dotClass}`} />
                {estadoBadgeConfig.label}
              </span>

              <button
                onClick={onClose}
                className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                aria-label="Cerrar modal"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
          </div>

          {/* Contenido Principal con Scroll */}
          <div className="p-4 sm:p-6 space-y-6 overflow-y-auto overscroll-contain">
            {/* Banner de Estado Cancelado */}
            {estado === "cancelado" && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-center gap-3 text-red-800"
              >
                <div className="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center shrink-0 text-red-600">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </div>
                <div className="text-xs">
                  <p className="font-semibold text-sm text-red-900">
                    Este turno se encuentra cancelado
                  </p>
                  <p className="text-red-700 mt-0.5">
                    El horario asignado ha quedado liberado en la grilla diaria para nuevas
                    reservas.
                  </p>
                </div>
              </div>
            )}

            {/* Tarjeta de Información del Cliente */}
            <div className="bg-gray-50/60 rounded-xl p-4 border border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Información del Cliente
                </span>
                {cliente.historialTurnos && (
                  <span className="text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full font-medium">
                    {cliente.historialTurnos} turnos previos
                  </span>
                )}
              </div>

              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-sm">
                  {iniciales || "CL"}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-base font-semibold text-gray-900 truncate">
                      {cliente.nombre}
                    </h4>
                    {customerReputation && customerReputation.totalRatings > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        <span>{customerReputation.averageRating}</span>
                        <span className="text-[10px] text-amber-600 font-normal">
                          ({customerReputation.totalRatings}{" "}
                          {customerReputation.totalRatings === 1 ? "reseña" : "reseñas"})
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                        <Star className="w-3 h-3 text-slate-400" />
                        <span>Sin reseñas</span>
                      </span>
                    )}
                  </div>
                  {cliente.telefono && (
                    <div className="flex items-center gap-1.5 text-sm text-gray-600 mt-0.5">
                      <svg
                        className="w-4 h-4 text-gray-400 shrink-0"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                        />
                      </svg>
                      <a
                        href={`tel:${cliente.telefono}`}
                        className="hover:underline hover:text-blue-600"
                      >
                        {cliente.telefono}
                      </a>
                    </div>
                  )}
                  {cliente.email && (
                    <div className="flex items-center gap-1.5 text-sm text-gray-600 mt-0.5">
                      <svg
                        className="w-4 h-4 text-gray-400 shrink-0"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                        />
                      </svg>
                      <a
                        href={`mailto:${cliente.email}`}
                        className="hover:underline hover:text-blue-600 truncate"
                      >
                        {cliente.email}
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {token && (
                <ClientRecord key={turno.id} appointmentId={String(turno.id)} token={token} />
              )}

              {/* Acciones de contacto rápido */}
              {cliente.telefono && (
                <div className="pt-2 flex items-center gap-2 border-t border-gray-200/60">
                  {token && (estado === "confirmado" || estado === "pendiente") && (
                    <AppointmentWhatsApp
                      key={`${turno.id}:${turno.fecha}:${turno.horaInicio}`}
                      appointmentId={String(turno.id)}
                      token={token}
                    />
                  )}
                  <a
                    href={`tel:${cliente.telefono}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
                  >
                    <svg
                      className="w-3.5 h-3.5 text-gray-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                      />
                    </svg>
                    Llamar
                  </a>
                </div>
              )}

              {/* Notas del cliente */}
              {(cliente.notas || turno.notas) && (
                <div className="bg-amber-50/70 border border-amber-200/70 rounded-lg p-2.5 text-xs text-amber-900 mt-2">
                  <span className="font-semibold block mb-0.5 text-amber-800">
                    Nota / Observación:
                  </span>
                  <p className="leading-relaxed">{cliente.notas || turno.notas}</p>
                </div>
              )}
            </div>

            {/* Detalles del Servicio y Turno */}
            <div className="space-y-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Detalles del Servicio
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Servicio */}
                <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
                    <svg
                      className="w-4 h-4 text-blue-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879a3 3 0 11-4.242-4.242 3 3 0 014.242 0z"
                      />
                    </svg>
                    <span>Servicio</span>
                  </div>
                  <div className="font-semibold text-gray-900 text-sm">{turno.servicio}</div>
                  {turno.precio !== undefined && (
                    <div className="text-xs text-gray-600 mt-0.5 font-medium">
                      ${turno.precio.toLocaleString("es-AR")}
                    </div>
                  )}
                </div>

                {/* Profesional */}
                <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
                    <svg
                      className="w-4 h-4 text-purple-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                      />
                    </svg>
                    <span>Profesional</span>
                  </div>
                  <div className="font-semibold text-gray-900 text-sm">
                    {turno.empleadoNombre || `Empleado #${turno.empleadoId}`}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">Asignado</div>
                </div>

                {/* Horario y Duración */}
                <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
                    <svg
                      className="w-4 h-4 text-emerald-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <span>Horario</span>
                  </div>
                  <div className="font-semibold text-gray-900 text-sm">{rangoHorario}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{fechaTexto}</div>
                </div>

                {/* Pago / Facturación */}
                <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
                    <svg
                      className="w-4 h-4 text-amber-500"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                      />
                    </svg>
                    <span>Pago</span>
                  </div>
                  <div className="font-semibold text-gray-900 text-sm">
                    {paymentLabel(turno.actualPaymentMethod ?? turno.expectedPaymentMethod) ||
                      turno.metodoPago ||
                      "En el local"}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {estado === "cancelado"
                      ? "Cancelado"
                      : estado === "completado"
                        ? "Visita completada"
                        : "Medio previsto"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {turno.redeemedRewardName && (
            <p className="px-6 pb-3 text-sm font-semibold">
              Beneficio reservado: {turno.redeemedRewardName} · {turno.redeemedPoints} puntos
            </p>
          )}
          {onRescheduled && token && (estado === "confirmado" || estado === "pendiente") && (
            <details className="px-6 pb-3 text-sm">
              <summary className="cursor-pointer font-semibold">Reprogramar turno</summary>
              <form
                className="mt-2 flex flex-wrap items-end gap-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const date = String(data.get("date"));
                  const startTime = String(data.get("startTime"));
                  setRescheduling(true);
                  setRescheduleError("");
                  try {
                    await apiFetch(`/appointments/${encodeURIComponent(turno.id)}/reschedule`, {
                      token,
                      method: "PATCH",
                      body: JSON.stringify({
                        date,
                        startTime,
                        endTime: calculateEndTime(startTime, Math.round(turno.duracion * 60)),
                      }),
                    });
                    onRescheduled();
                    onClose();
                  } catch (error) {
                    setRescheduleError(
                      error instanceof Error ? error.message : "No se pudo reprogramar.",
                    );
                  } finally {
                    setRescheduling(false);
                  }
                }}
              >
                <label>
                  Fecha
                  <input name="date" className="block rounded border p-1" type="date" required />
                </label>
                <label>
                  Hora
                  <input
                    name="startTime"
                    className="block rounded border p-1"
                    type="time"
                    required
                  />
                </label>
                <button disabled={rescheduling} className="rounded bg-blue-700 p-2 text-white">
                  Guardar horario
                </button>
                {rescheduleError && <p role="alert">{rescheduleError}</p>}
              </form>
            </details>
          )}
          {/* Footer con Acciones */}
          <div className="px-4 sm:px-6 py-4 border-t border-gray-100 bg-gray-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div>
              {onCancelTurno && estado !== "cancelado" && estado !== "completado" ? (
                <button
                  type="button"
                  onClick={() => setIsConfirmOpen(true)}
                  className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 active:bg-red-200 border border-red-200 rounded-lg transition inline-flex items-center gap-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-500/20"
                  aria-haspopup="dialog"
                >
                  <svg
                    className="w-3.5 h-3.5 text-red-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                  Cancelar Turno
                </button>
              ) : estado === "cancelado" ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  Turno Cancelado
                </div>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              {onCompleteTurno &&
                ["confirmado", "pendiente"].includes(estado) &&
                salonAppointmentEnded(turno.fecha, turno.endTime) && (
                  <button
                    type="button"
                    className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white"
                    onClick={() => {
                      setPaidAmount(turno.precio?.toString() ?? "");
                      setActualPaymentMethod(turno.expectedPaymentMethod || "efectivo");
                      setCompletionError("");
                      setIsCompleteOpen(true);
                    }}
                  >
                    Completar visita
                  </button>
                )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition focus:outline-none focus:ring-2 focus:ring-gray-300 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Diálogo de Confirmación de Cancelación */}
      <AlertDialog
        isOpen={isCompleteOpen}
        onClose={() => {
          if (!isCompleting) setIsCompleteOpen(false);
        }}
        onConfirm={handleConfirmComplete}
        isLoading={isCompleting}
        title="Completar Turno y Calificar Cliente"
        confirmText={isCompleting ? "Completando..." : "Completar Turno"}
        cancelText="Cancelar"
      >
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Monto Cobrado
              </label>
              <input
                type="number"
                className="w-full border-gray-300 rounded-lg shadow-xs focus:ring-blue-500 focus:border-blue-500 text-sm p-2 border"
                id="completed-paid-amount"
                min="0"
                step="0.01"
                placeholder={turno?.precio ? `$${turno.precio}` : "Ej. 3500"}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Propina (Opcional)
              </label>
              <input
                type="number"
                className="w-full border-gray-300 rounded-lg shadow-xs focus:ring-blue-500 focus:border-blue-500 text-sm p-2 border"
                placeholder="Ej. 500"
                value={tip}
                onChange={(e) => setTip(e.target.value)}
              />
            </div>
          </div>

          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Medio de pago real</span>
            <select
              className="w-full rounded-lg border border-slate-300 p-2"
              value={actualPaymentMethod}
              onChange={(event) => setActualPaymentMethod(event.target.value)}
            >
              {salonPaymentMethods.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {completionError && (
            <p role="alert" className="text-sm text-rose-700">
              {completionError}
            </p>
          )}
          <div className="border-t border-gray-200 pt-3 space-y-3">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              Calificación del Cliente
            </span>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Puntualidad y Comportamiento
              </label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setCustomerRating(star)}
                    className="p-1 hover:scale-110 transition-transform cursor-pointer"
                  >
                    <Star
                      className={`w-6 h-6 ${
                        star <= customerRating
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-300 hover:text-amber-200"
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-bold text-slate-700">{customerRating} de 5</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Asistencia</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: "a_tiempo", label: "Puntual" },
                  { value: "tarde", label: "Llegó tarde" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPunctuality(opt.value)}
                    className={`py-1.5 px-2 text-xs font-medium rounded-lg border text-center transition cursor-pointer ${
                      punctuality === opt.value
                        ? "bg-blue-50 border-blue-300 text-blue-700 font-semibold"
                        : "bg-white border-gray-200 text-slate-600 hover:bg-gray-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Nota privada sobre el cliente (Opcional)
              </label>
              <input
                type="text"
                className="w-full border-gray-300 rounded-lg shadow-xs focus:ring-blue-500 focus:border-blue-500 text-xs p-2 border"
                placeholder="Ej. Muy educado, dejó propina, prefiere pelo corto..."
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
              />
            </div>
          </div>
        </div>
      </AlertDialog>

      <AlertDialog
        isOpen={isConfirmOpen}
        onClose={() => {
          if (!isCancelling) setIsConfirmOpen(false);
        }}
        onConfirm={handleConfirmCancel}
        isLoading={isCancelling}
        title="¿Confirmar cancelación del turno?"
        variant="danger"
        confirmText={isCancelling ? "Cancelando..." : "Sí, cancelar turno"}
        cancelText="No, conservar turno"
        icon={
          <svg
            className="w-6 h-6 text-red-600"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
            />
          </svg>
        }
        description={
          <div className="space-y-3">
            <p className="text-gray-600">
              ¿Estás seguro de que deseas cancelar la cita de{" "}
              <span className="font-semibold text-gray-900">{cliente.nombre}</span>?
            </p>

            <div className="bg-gray-50 rounded-xl p-3 border border-gray-100 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-medium">Servicio:</span>
                <span className="font-semibold text-gray-800">{turno.servicio}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-medium">Horario:</span>
                <span className="font-medium text-gray-800">{rangoHorario}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-medium">Fecha:</span>
                <span className="font-medium text-gray-800">{fechaTexto}</span>
              </div>
              {turno.empleadoNombre && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500 font-medium">Profesional:</span>
                  <span className="font-medium text-gray-800">{turno.empleadoNombre}</span>
                </div>
              )}
            </div>

            <p className="text-xs text-amber-700 bg-amber-50/80 border border-amber-200/80 rounded-lg p-2.5 leading-relaxed">
              El horario quedará inmediatamente liberado en la grilla y el turno cambiará a estado
              cancelado.
            </p>
          </div>
        }
      />
    </>
  );
}
