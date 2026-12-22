"use client";

import React, { useState, useEffect, useCallback } from "react";
import TurnoDetalleModal, { Turno } from "@/components/turnos/TurnoDetalleModal";
import { TurnoTimelineGrid } from "@/components/turnos/TurnoTimelineGrid";
import { NuevoTurnoModal } from "@/components/turnos/NuevoTurnoModal";
import { CustomSelect } from "@/components/ui/custom-select";
import { UserCheck, Plus } from "lucide-react";

import { useDailyAppointments } from "@/hooks/useDailyAppointments";
import { AppointmentsService } from "@/lib/appointments-service";
import { Appointment } from "@/types/appointment";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";

const mapAppointmentToTurno = (appt: Appointment): Turno => {
  const [hours, minutes] = appt.startTime.split(":").map(Number);
  const horaInicio = hours + minutes / 60;
  const [endHour, endMinute] = appt.endTime.split(":").map(Number);
  const duracion = endHour + endMinute / 60 - horaInicio;

  return {
    id: appt.id,
    redeemedRewardName: appt.redeemedRewardName,
    redeemedPoints: appt.redeemedPoints,
    empleadoId: appt.employeeId,
    empleadoNombre: appt.employeeName || "Empleado",
    horaInicio,
    duracion,
    cliente: {
      nombre: appt.customerName,
      telefono: appt.customerPhone,
      email: appt.customerEmail,
      notas: appt.notes,
    },
    servicio: appt.serviceName || "Servicio",
    precio: appt.price,
    estado: (appt.status === "pending"
      ? "pendiente"
      : appt.status === "confirmed"
        ? "confirmado"
        : appt.status === "cancelled"
          ? "cancelado"
          : appt.status === "completed"
            ? "completado"
            : "confirmado") as any,
    fecha: appt.date,
    endTime: appt.endTime,
    expectedPaymentMethod: appt.expectedPaymentMethod,
    actualPaymentMethod: appt.actualPaymentMethod,
  };
};

export default function TurnosPage() {
  const { user, token, loading: authLoading } = useAuth();
  const tenantId = user?.tenantId;
  const isEmployee = user?.role === "employee";
  const isOwner = user?.role === "owner" || user?.role === "superadmin";

  const [staffResult, setStaffResult] = useState<{
    businessId: string;
    token: string;
    employees: { id: string; nombre: string }[];
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!tenantId || !token || (!isEmployee && !isOwner)) return;
    const controller = new AbortController();

    AppointmentsService.listStaff(tenantId, token, controller.signal)
      .then((staff) => {
        if (controller.signal.aborted) return;
        setStaffResult({
          businessId: tenantId,
          token,
          employees: staff.map(({ id, name }) => ({ id, nombre: name })),
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setStaffResult({
          businessId: tenantId,
          token,
          employees: [],
          error: "No pudimos cargar los profesionales de tu agenda.",
        });
      });

    return () => controller.abort();
  }, [tenantId, token, isEmployee, isOwner]);

  const currentStaff =
    staffResult?.businessId === tenantId && staffResult?.token === token ? staffResult : null;
  const empleados = currentStaff?.employees ?? [];
  const [salonHours, setSalonHours] = useState<{ businessId: string; openHours?: string }>();
  useEffect(() => {
    if (!tenantId) return;
    const controller = new AbortController();
    apiFetch<{ openHours?: string }>(`/businesses/public/${encodeURIComponent(tenantId)}`, {
      signal: controller.signal,
    })
      .then(({ openHours }) => {
        if (!controller.signal.aborted) setSalonHours({ businessId: tenantId, openHours });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [tenantId]);

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<"day" | "week">("day");
  const [selectedTurnoId, setSelectedTurnoId] = useState<string | number | null>(null);
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState<string>("all");
  const [isNewTurnoModalOpen, setIsNewTurnoModalOpen] = useState(false);
  const [selectedSlotHour, setSelectedSlotHour] = useState<number>();
  const [selectedSlotEmployeeId, setSelectedSlotEmployeeId] = useState<string>();
  const [actionError, setActionError] = useState("");

  const activeEmployeeFilter = empleados.find((employee) => employee.id === selectedEmployeeFilter);
  const filteredEmpleados = isOwner && activeEmployeeFilter ? [activeEmployeeFilter] : empleados;
  const { appointments, error, refresh } = useDailyAppointments(tenantId, selectedDate, {
    token: isEmployee || isOwner ? token : null,
    employeeId: isOwner ? activeEmployeeFilter?.id : undefined,
    week: viewMode === "week",
  });
  const visibleEmployeeIds = new Set(filteredEmpleados.map((employee) => employee.id));
  const turnos = appointments
    .filter((appointment) => visibleEmployeeIds.has(appointment.employeeId))
    .map(mapAppointmentToTurno);
  const selectedTurno = turnos.find((turno) => turno.id === selectedTurnoId) ?? null;

  const handleCancelTurno = async (turnoId: number | string) => {
    if (!token) return;
    setActionError("");
    try {
      await AppointmentsService.cancel(turnoId.toString(), token);
      refresh();
    } catch {
      setActionError("No pudimos cancelar el turno.");
    }
  };

  const handleCompleteTurno = async (
    turnoId: number | string,
    data: { paidAmount: number; tip?: number; actualPaymentMethod: string },
  ) => {
    if (!token) return;
    setActionError("");
    try {
      await AppointmentsService.complete(
        turnoId.toString(),
        { status: "completed", ...data },
        token,
      );
      refresh();
    } catch {
      setActionError("No pudimos completar el turno.");
      throw new Error("No pudimos completar el turno.");
    }
  };

  const firstEmployeeId = filteredEmpleados[0]?.id;
  const handleOpenNewTurno = useCallback(
    (hora?: number, empleadoId?: string) => {
      const targetEmployeeId = empleadoId || firstEmployeeId;
      if (!targetEmployeeId) return;
      setSelectedSlotHour(hora);
      setSelectedSlotEmployeeId(targetEmployeeId);
      setIsNewTurnoModalOpen(true);
    },
    [firstEmployeeId],
  );

  // Atajos de teclado estilo Notion Calendar / Cron: [N] Nuevo turno, [W] Semana, [D] Día
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      if (activeTag === "input" || activeTag === "textarea" || activeTag === "select") {
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        handleOpenNewTurno();
      } else if (e.key === "w" || e.key === "W") {
        e.preventDefault();
        setViewMode("week");
      } else if (e.key === "d" || e.key === "D") {
        e.preventDefault();
        setViewMode("day");
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleOpenNewTurno]);

  return (
    <div className="flex flex-col h-full bg-transparent">
      <div className="p-4 border-b flex flex-wrap justify-between items-center gap-3 bg-white rounded-t-2xl shadow-xs border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-black text-slate-800 tracking-tight">
              {isEmployee ? "Mi Agenda Personal" : "Agenda General"}
            </h2>
            {isEmployee ? (
              <span className="px-2.5 py-0.5 text-xs font-semibold bg-blue-100 text-blue-700 rounded-full border border-blue-200">
                Empleado
              </span>
            ) : null}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isEmployee
              ? "Visualiza tus citas asignadas en línea de tiempo continua. Presiona [N] para agendar rápido."
              : "Línea de tiempo diaria y semanal. Presiona [N] para nuevo turno, [W] semana o [D] día."}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {isEmployee ? (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl text-xs font-semibold">
              <UserCheck className="w-4 h-4 text-blue-600" />
              <span>Agenda: {filteredEmpleados[0]?.nombre || "Mi Usuario"}</span>
            </div>
          ) : (
            isOwner && (
              <div className="w-full min-w-0 sm:w-56">
                <CustomSelect
                  aria-label="Filtrar agenda por profesional"
                  value={selectedEmployeeFilter}
                  onChange={(val) => setSelectedEmployeeFilter(val as string)}
                  options={[
                    { value: "all", label: "Todos los empleados" },
                    ...empleados.map((e) => ({ value: e.id, label: e.nombre })),
                  ]}
                />
              </div>
            )
          )}
          <button
            onClick={() => handleOpenNewTurno()}
            disabled={!firstEmployeeId}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-default"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Turno</span>
            <kbd className="hidden sm:inline px-1.5 py-0.5 text-[10px] font-mono bg-blue-700/80 rounded border border-blue-500 text-white">
              N
            </kbd>
          </button>
        </div>
      </div>

      {(!authLoading && !tenantId) || currentStaff?.error || error || actionError ? (
        <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
          {currentStaff?.error ||
            actionError ||
            (error
              ? "No pudimos cargar los turnos de la agenda."
              : "Tu cuenta no tiene un negocio asignado.")}
        </p>
      ) : null}

      <div className="flex-1 overflow-auto pt-4">
        <TurnoTimelineGrid
          turnos={turnos}
          empleados={filteredEmpleados}
          selectedDate={selectedDate}
          onDateChange={setSelectedDate}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onSelectTurno={(turno) => setSelectedTurnoId(turno.id)}
          onSlotClick={
            firstEmployeeId
              ? (hora, empId, date) => {
                  if (date) setSelectedDate(date);
                  handleOpenNewTurno(hora, empId);
                }
              : undefined
          }
          openHours={salonHours?.businessId === tenantId ? salonHours?.openHours : undefined}
        />
      </div>

      {/* Modal de Detalles del Turno */}
      <TurnoDetalleModal
        turno={selectedTurno}
        onClose={() => setSelectedTurnoId(null)}
        onCancelTurno={handleCancelTurno}
        onCompleteTurno={handleCompleteTurno}
        onRescheduled={refresh}
      />

      {/* Modal de Nuevo Turno Rápido (Walk-in) */}
      {isNewTurnoModalOpen && tenantId && token && firstEmployeeId && (
        <NuevoTurnoModal
          onClose={() => setIsNewTurnoModalOpen(false)}
          onCreated={() => {
            setIsNewTurnoModalOpen(false);
            refresh();
          }}
          initialHour={selectedSlotHour}
          initialEmployeeId={selectedSlotEmployeeId}
          initialDate={selectedDate}
          employees={empleados}
          businessId={tenantId}
          token={token}
        />
      )}
    </div>
  );
}
