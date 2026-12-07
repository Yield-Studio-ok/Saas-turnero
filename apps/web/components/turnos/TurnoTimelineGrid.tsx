"use client";

import { useEffect, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Turno } from "@/components/turnos/TurnoDetalleModal";
import { agendaDayRange, agendaWeek, formatAgendaTime } from "@/lib/agenda-day";
import { formatDateToYYYYMMDD } from "@/lib/appointments-service";

interface Empleado {
  id: string;
  nombre: string;
}

export interface TurnoTimelineGridProps {
  turnos: Turno[];
  empleados: Empleado[];
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  viewMode: "day" | "week";
  onViewModeChange: (mode: "day" | "week") => void;
  onSelectTurno: (turno: Turno) => void;
  onSlotClick?: (hora: number, empleadoId: string, date: Date) => void;
  openHours?: string;
}

const PIXELS_PER_MINUTE = 1.5;

const statusColor: Record<string, string> = {
  confirmado: "border-blue-300 bg-blue-50 text-blue-950",
  completado: "border-emerald-300 bg-emerald-50 text-emerald-950",
  pendiente: "border-amber-300 bg-amber-50 text-amber-950",
  cancelado: "border-rose-300 bg-rose-50 text-rose-950",
};

function appointmentInfo(turno: Turno) {
  const start = Math.round(turno.horaInicio * 60);
  const end = Math.round((turno.horaInicio + turno.duracion) * 60);
  return {
    start,
    end,
    time: `${formatAgendaTime(start)}–${formatAgendaTime(end)}`,
    customer:
      typeof turno.cliente === "string" ? turno.cliente : turno.cliente?.nombre || "Cliente",
  };
}

export function TurnoTimelineGrid({
  turnos,
  empleados,
  selectedDate,
  onDateChange,
  viewMode,
  onViewModeChange,
  onSelectTurno,
  onSlotClick,
  openHours,
}: TurnoTimelineGridProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const week = agendaWeek(selectedDate);
  const weekView = viewMode === "week";
  const dates = weekView ? week : [selectedDate];
  const displayedDate = formatDateToYYYYMMDD(selectedDate);
  const today = formatDateToYYYYMMDD(now);
  const currentMinute = now.getHours() * 60 + now.getMinutes();
  const appointments = turnos.toSorted((a, b) => a.horaInicio - b.horaInicio);
  const appointmentsFor = (date: Date) =>
    appointments.filter(({ fecha }) => fecha === formatDateToYYYYMMDD(date));
  const { start, end } = agendaDayRange(openHours, dates.flatMap(appointmentsFor));
  const slots = [
    ...new Set([
      start,
      ...Array.from(
        { length: Math.ceil((end - Math.ceil(start / 30) * 30) / 30) },
        (_, index) => Math.ceil(start / 30) * 30 + index * 30,
      ),
      end,
    ]),
  ];
  const position = (minute: number) => (minute - start) * PIXELS_PER_MINUTE;
  const shiftDate = (direction: number) => {
    const date = new Date(selectedDate);
    date.setDate(date.getDate() + direction * (weekView ? 7 : 1));
    onDateChange(date);
  };

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              aria-label="Anterior"
              className="p-2 hover:bg-slate-100"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => onDateChange(new Date())}
              className="px-2 py-1 text-sm font-semibold"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => shiftDate(1)}
              aria-label="Siguiente"
              className="p-2 hover:bg-slate-100"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <h3 className="text-sm font-semibold capitalize sm:text-base">
            {selectedDate.toLocaleDateString("es-AR", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </h3>
        </div>
        <div className="flex rounded-lg border border-slate-200 p-0.5 text-sm font-semibold">
          {(["day", "week"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={viewMode === mode}
              onClick={() => onViewModeChange(mode)}
              className="rounded-md px-3 py-1.5 aria-pressed:bg-blue-600 aria-pressed:text-white"
            >
              {mode === "day" ? "Día" : "Semana"}
            </button>
          ))}
        </div>
      </header>

      <nav
        aria-label="Fechas de la semana"
        className="grid grid-cols-7 border-b border-slate-200 px-2 py-1.5 md:px-4"
      >
        {week.map((date) => {
          const key = formatDateToYYYYMMDD(date);
          return (
            <button
              type="button"
              key={key}
              aria-pressed={key === displayedDate}
              onClick={() => onDateChange(date)}
              className="rounded-lg py-1.5 text-xs capitalize hover:bg-slate-100 aria-pressed:bg-blue-600 aria-pressed:text-white"
            >
              <span className="block">
                {date.toLocaleDateString("es-AR", { weekday: "short" })}
              </span>
              <span className="font-bold">{date.getDate()}</span>
            </button>
          );
        })}
      </nav>

      <div className="space-y-4 p-3 md:hidden">
        {dates.map((date) => {
          const dateAppointments = appointmentsFor(date);
          return (
            <div key={formatDateToYYYYMMDD(date)} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-xs font-semibold capitalize">
                  <Calendar className="size-4 text-blue-600" />
                  {date.toLocaleDateString("es-AR", { weekday: "long", day: "numeric" })}
                </h4>
                {onSlotClick && empleados[0] && (
                  <button
                    type="button"
                    onClick={() => onSlotClick(start / 60, empleados[0].id, date)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-blue-700"
                  >
                    <Plus className="size-4" /> Agendar
                  </button>
                )}
              </div>
              {dateAppointments.length === 0 && (
                <p className="text-sm text-slate-600">Sin turnos</p>
              )}
              {dateAppointments.map((turno) => {
                const { time, customer } = appointmentInfo(turno);
                return (
                  <button
                    key={turno.id}
                    type="button"
                    onClick={() => onSelectTurno(turno)}
                    className={`block w-full rounded-lg border border-l-4 px-3 py-2 text-left ${statusColor[turno.estado ?? ""] ?? "border-slate-300 bg-slate-50 text-slate-950"}`}
                  >
                    <span className="block font-mono text-xs font-semibold">{time}</span>
                    <span className="block break-words text-sm font-semibold">
                      {turno.servicio}
                    </span>
                    <span className="block break-words text-xs">{customer}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      <div
        role="region"
        aria-label="Grilla de horarios"
        tabIndex={0}
        className="m-3 hidden max-h-[min(65vh,44rem)] overflow-auto rounded-xl border border-slate-200 md:block"
      >
        <div
          className="grid"
          style={{
            gridTemplateColumns: `4rem repeat(${Math.max(1, dates.length * empleados.length)}, minmax(8rem, 1fr))`,
          }}
        >
          <div className="sticky top-0 left-0 z-30 border-b border-r border-slate-200 bg-slate-100 p-2 text-center text-xs font-semibold">
            Hora
          </div>
          {dates.flatMap((date) =>
            empleados.map((employee) => (
              <div
                key={`${formatDateToYYYYMMDD(date)}:${employee.id}`}
                className="sticky top-0 z-20 border-b border-r border-slate-200 bg-slate-100 p-2 text-center text-xs font-semibold"
              >
                {weekView && (
                  <span className="block capitalize">
                    {date.toLocaleDateString("es-AR", { weekday: "short", day: "numeric" })}
                  </span>
                )}
                {employee.nombre}
              </div>
            )),
          )}
          <div
            className="sticky left-0 z-20 border-r border-slate-200 bg-white"
            style={{ height: position(end) + 22 }}
          >
            {slots.map((minute) => (
              <span
                key={minute}
                className="absolute right-2 font-mono text-xs text-slate-600"
                style={{ top: position(minute) }}
              >
                {formatAgendaTime(minute)}
              </span>
            ))}
          </div>
          {dates.flatMap((date) => {
            const dateKey = formatDateToYYYYMMDD(date);
            const showNow = dateKey === today && start <= currentMinute && currentMinute < end;
            return empleados.map((employee) => (
              <div key={`${dateKey}:${employee.id}`} className="relative border-r border-slate-200">
                {slots.map((minute, index) => (
                  <div
                    key={minute}
                    className="absolute inset-x-0 border-t border-slate-200"
                    style={{
                      top: position(minute),
                      height: position(slots[index + 1] ?? minute) - position(minute),
                    }}
                  >
                    {onSlotClick && minute < end && (
                      <button
                        type="button"
                        aria-label={`Agendar con ${employee.nombre} a las ${formatAgendaTime(minute)}`}
                        onClick={() => onSlotClick(minute / 60, employee.id, date)}
                        className="grid h-full w-full place-items-center text-blue-700 opacity-0 hover:bg-blue-50 hover:opacity-100 focus:opacity-100"
                      >
                        <Plus className="size-4" />
                      </button>
                    )}
                  </div>
                ))}
                {appointmentsFor(date)
                  .filter(({ empleadoId }) => empleadoId === employee.id)
                  .map((turno) => {
                    const info = appointmentInfo(turno);
                    const height = position(info.end) - position(info.start);
                    return (
                      <button
                        key={turno.id}
                        type="button"
                        aria-label={`${info.time}, ${turno.servicio}, ${info.customer}, ${turno.estado}`}
                        title={`${info.time} · ${turno.servicio} · ${info.customer}`}
                        onClick={() => onSelectTurno(turno)}
                        className={`absolute inset-x-1 z-10 overflow-hidden rounded-md border border-l-4 px-1.5 text-left leading-3 ${statusColor[turno.estado ?? ""] ?? "border-slate-300 bg-slate-50 text-slate-950"}`}
                        style={{ top: position(info.start), height }}
                      >
                        <span className="block truncate font-mono text-[10px]">{info.time}</span>
                        <span className="block truncate text-xs font-semibold">
                          {turno.servicio}
                        </span>
                        {height >= 40 && (
                          <span className="block truncate text-[11px]">{info.customer}</span>
                        )}
                      </button>
                    );
                  })}
                {showNow && (
                  <div
                    aria-label="Hora actual"
                    role="img"
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-rose-500"
                    style={{ top: position(currentMinute) }}
                  />
                )}
              </div>
            ));
          })}
        </div>
      </div>
    </section>
  );
}
