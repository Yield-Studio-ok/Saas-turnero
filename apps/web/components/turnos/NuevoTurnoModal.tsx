"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Calendar,
  Clock,
  User,
  Scissors,
  Phone,
  Mail,
  FileText,
  CheckCircle2,
} from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { createAppointment, formatDateToYYYYMMDD } from "@/lib/appointments-service";
import { CustomSelect } from "@/components/ui/custom-select";

interface ServiceEmployeeOverride {
  employeeId: string;
  customDuration: number | null;
  customPrice: number | null;
  isActive: boolean;
}

interface ServiceOption {
  id: string;
  name: string;
  price: number;
  duration: number; // in minutes
  employeeServices?: ServiceEmployeeOverride[];
}

function getEffectiveService(service: ServiceOption | undefined, employeeId: string) {
  if (!service) return { allowed: false, duration: 0, price: 0 };
  const active = (service.employeeServices ?? []).filter((entry) => entry.isActive);
  if (active.length === 0) {
    return { allowed: true, duration: service.duration, price: service.price };
  }
  const match = active.find((entry) => entry.employeeId === employeeId);
  if (!match) return { allowed: false, duration: service.duration, price: service.price };
  return {
    allowed: true,
    duration: match.customDuration ?? service.duration,
    price: match.customPrice ?? service.price,
  };
}

interface TimeSlot {
  startTime: string;
  endTime: string;
}

interface NuevoTurnoModalProps {
  onClose: () => void;
  onCreated: () => void;
  initialHour?: number;
  initialEmployeeId?: string;
  initialDate: Date;
  employees: { id: string; nombre: string }[];
  businessId: string;
  token: string;
}

export function NuevoTurnoModal({
  onClose,
  onCreated,
  initialHour,
  initialEmployeeId,
  initialDate,
  employees,
  businessId,
  token,
}: NuevoTurnoModalProps) {
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(
    initialEmployeeId || employees[0]?.id || "",
  );
  const [date, setDate] = useState(() => formatDateToYYYYMMDD(initialDate));

  const preferredStart =
    initialHour === undefined
      ? "10:00"
      : `${Math.floor(initialHour).toString().padStart(2, "0")}:${Math.round((initialHour % 1) * 60)
          .toString()
          .padStart(2, "0")}`;
  const [startTime, setStartTime] = useState(preferredStart);
  const [availability, setAvailability] = useState<{
    query: string;
    slots: TimeSlot[];
    error?: string;
  }>();
  const [availabilityVersion, setAvailabilityVersion] = useState(0);
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ businessId });
    apiFetch<ServiceOption[]>(`/services/public?${query}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setServices(data);
        setSelectedServiceId(data[0]?.id ?? "");
      })
      .catch(() => {
        if (!controller.signal.aborted) setErrorMsg("No pudimos cargar los servicios del negocio.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingServices(false);
      });

    return () => controller.abort();
  }, [businessId]);

  const currentService = services.find((service) => service.id === selectedServiceId);
  const eligibleEmployees = currentService
    ? employees.filter((employee) => getEffectiveService(currentService, employee.id).allowed)
    : employees;
  const selectedEmployee =
    eligibleEmployees.find((employee) => employee.id === selectedEmployeeId) ??
    eligibleEmployees[0];
  const effectiveService = selectedEmployee
    ? getEffectiveService(currentService, selectedEmployee.id)
    : currentService
      ? { allowed: false, duration: currentService.duration, price: currentService.price }
      : { allowed: false, duration: 0, price: 0 };
  const slotsQuery =
    selectedEmployee && currentService && date
      ? new URLSearchParams({
          employeeId: selectedEmployee.id,
          serviceId: currentService.id,
          date,
        }).toString()
      : "";
  const currentAvailability = availability?.query === slotsQuery ? availability : undefined;
  const slots = currentAvailability?.slots ?? [];
  const selectedSlot = slots.find((slot) => slot.startTime === startTime) ?? slots[0];

  useEffect(() => {
    if (!slotsQuery) return;

    const controller = new AbortController();
    apiFetch<TimeSlot[]>(`/appointments/available-slots?${slotsQuery}`, {
      signal: controller.signal,
    })
      .then((slots) => {
        if (!controller.signal.aborted) setAvailability({ query: slotsQuery, slots });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAvailability({
            query: slotsQuery,
            slots: [],
            error: "No pudimos cargar los horarios.",
          });
        }
      });
    return () => controller.abort();
  }, [slotsQuery, availabilityVersion]);

  const reloadAvailability = () => {
    setAvailability(undefined);
    setAvailabilityVersion((version) => version + 1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setErrorMsg("Por favor ingresa el nombre del cliente");
      return;
    }

    if (!currentService || !selectedEmployee || !selectedSlot) {
      setErrorMsg("Seleccioná un horario disponible.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      await createAppointment(
        businessId,
        {
          serviceId: currentService.id,
          serviceName: currentService.name,
          employeeId: selectedEmployee.id,
          date,
          startTime: selectedSlot.startTime,
          endTime: selectedSlot.endTime,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || undefined,
          customerEmail: customerEmail.trim() || undefined,
          price: effectiveService.price,
          duration: effectiveService.duration,
          notes: notes.trim() || "Turno manual (Walk-in)",
          status: "confirmed",
        },
        token,
        "staff",
      );

      onCreated();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrorMsg("Ese horario ya no está disponible. Elegí otro horario.");
        reloadAvailability();
      } else {
        setErrorMsg(error instanceof Error ? error.message : "Error al crear el turno");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-2rem)]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center font-bold">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">Nuevo Turno Rápido</h2>
              <p className="text-xs text-slate-500">Agendar atención presencial o walk-in</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain custom-scrollbar"
        >
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Customer Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-blue-600" />
              Nombre del Cliente *
            </label>
            <input
              type="text"
              required
              placeholder="Ej. Marcos Rodríguez"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition"
            />
          </div>

          {/* Customer Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                Teléfono <span className="text-slate-400 font-normal">(Opcional)</span>
              </label>
              <input
                type="tel"
                placeholder="11-2345-6789"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                Email <span className="text-slate-400 font-normal">(Opcional)</span>
              </label>
              <input
                type="email"
                placeholder="cliente@ejemplo.com"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition"
              />
            </div>
          </div>

          {/* Service Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <Scissors className="w-3.5 h-3.5 text-slate-500" />
              Servicio
            </label>
            <CustomSelect
              aria-label="Servicio"
              placeholder={loadingServices ? "Cargando servicios…" : "No hay servicios disponibles"}
              disabled={services.length === 0}
              value={selectedServiceId}
              onChange={(val) => setSelectedServiceId(val as string)}
              options={services.map((s) => ({
                value: s.id,
                label: `${s.name} - $${s.price.toLocaleString("es-AR")} (${s.duration} min)`,
              }))}
            />
          </div>

          {/* Professional Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-500" />
              Profesional Asignado
            </label>
            <CustomSelect
              aria-label="Profesional asignado"
              placeholder="Sin profesionales habilitados"
              disabled={eligibleEmployees.length === 0}
              value={selectedEmployee?.id ?? ""}
              onChange={setSelectedEmployeeId}
              options={eligibleEmployees.map((employee) => ({
                value: employee.id,
                label: employee.nombre,
              }))}
            />
          </div>

          {/* Date and Times */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" /> Fecha
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" /> Inicio
              </label>
              <CustomSelect
                aria-label="Inicio"
                placeholder={slotsQuery && !currentAvailability ? "Cargando…" : "Sin horarios"}
                disabled={slots.length === 0}
                value={selectedSlot?.startTime ?? ""}
                onChange={setStartTime}
                options={slots.map((slot) => ({ value: slot.startTime, label: slot.startTime }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" /> Fin
              </label>
              <div className="w-full px-2.5 py-2 text-xs bg-slate-100 border border-slate-200 rounded-xl text-slate-600 font-bold flex items-center justify-center">
                {selectedSlot?.endTime ?? "—"}
              </div>
            </div>
          </div>

          {currentAvailability?.error ? (
            <p className="text-xs text-rose-700" role="status">
              {currentAvailability.error}{" "}
              <button type="button" onClick={reloadAvailability} className="underline">
                Reintentar
              </button>
            </p>
          ) : currentAvailability && slots.length === 0 ? (
            <p className="text-xs text-slate-600" role="status">
              No hay horarios disponibles para este profesional, servicio y fecha.
            </p>
          ) : null}

          {/* Price & Summary Box */}
          {currentService && (
            <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-blue-900 block">
                  {currentService.name}
                </span>
                <span className="text-[11px] text-blue-700">
                  Duración: {effectiveService.duration} min
                </span>
              </div>
              <div className="text-right">
                <span className="text-sm font-extrabold text-blue-900">
                  ${effectiveService.price.toLocaleString("es-AR")}
                </span>
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              Notas Adicionales
            </label>
            <input
              type="text"
              placeholder="Ej. Viene con turno previo cancelado / Cliente frecuente"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedSlot}
              className="px-5 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? "Guardando..." : "Confirmar Turno"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default NuevoTurnoModal;
