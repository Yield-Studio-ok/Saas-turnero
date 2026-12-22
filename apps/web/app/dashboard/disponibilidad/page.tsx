"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CalendarX, Clock, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";

type Professional = { id: string; name: string };
type TimeRange = { startTime: string; endTime: string };
type WeeklyRange = TimeRange & { dayOfWeek: number };
type DaySchedule = { dayOfWeek: number; name: string; ranges: TimeRange[] };
type BlockedSlot = TimeRange & { id: string; date: string; reason: string | null };

const days = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
const inputClass = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800";

function groupSchedule(ranges: WeeklyRange[]): DaySchedule[] {
  return weekdayOrder.map((dayOfWeek) => ({
    dayOfWeek,
    name: days[dayOfWeek],
    ranges: ranges
      .filter((range) => range.dayOfWeek === dayOfWeek)
      .map(({ startTime, endTime }) => ({ startTime, endTime })),
  }));
}

function displayError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function DisponibilidadPage() {
  const { user, token } = useAuth();
  const businessId = user?.tenantId;

  if (!businessId || !token) {
    return <p className="text-sm text-slate-600">No hay un negocio asociado a tu cuenta.</p>;
  }

  return (
    <ProfessionalSchedules
      key={businessId}
      businessId={businessId}
      token={token}
      canManageSalon={user.role === "owner" || user.role === "superadmin"}
    />
  );
}

function ProfessionalSchedules({
  businessId,
  token,
  canManageSalon,
}: {
  businessId: string;
  token: string;
  canManageSalon: boolean;
}) {
  const [professionals, setProfessionals] = useState<Professional[]>();
  const [selectedId, setSelectedId] = useState("");
  const [staffError, setStaffError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ businessId });
    apiFetch<Professional[]>(`/appointments/staff?${query}`, { token, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setProfessionals(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setStaffError(true);
      });
    return () => controller.abort();
  }, [businessId, token, loadAttempt]);

  const professional = professionals?.find(({ id }) => id === selectedId) ?? professionals?.[0];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-800">Disponibilidad</h1>
          <p className="mt-1 text-sm text-slate-600">
            Las franjas de cada profesional deben quedar dentro del horario de atención.
          </p>
          {canManageSalon && (
            <Link
              href="/dashboard/perfil"
              className="mt-2 inline-block text-sm font-semibold text-blue-700 underline"
            >
              Editar apertura y cierre del salón
            </Link>
          )}
        </div>
        {professionals && professionals.length > 1 ? (
          <label className="flex max-w-full flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
            Profesional
            <select
              className={`${inputClass} max-w-full min-w-0`}
              value={professional?.id}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {professionals.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : professional ? (
          <p className="text-sm text-slate-600">{professional.name}</p>
        ) : null}
      </header>

      {staffError ? (
        <p role="alert" className="text-sm text-rose-700">
          No pudimos cargar los profesionales.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setStaffError(false);
              setLoadAttempt((attempt) => attempt + 1);
            }}
          >
            Reintentar
          </button>
        </p>
      ) : !professionals ? (
        <p role="status" className="text-sm text-slate-600">
          Cargando profesionales…
        </p>
      ) : professional ? (
        <AvailabilityEditor
          key={professional.id}
          employeeId={professional.id}
          businessId={businessId}
          token={token}
        />
      ) : (
        <p className="text-sm text-slate-600">No hay profesionales en este negocio.</p>
      )}
    </div>
  );
}

function AvailabilityEditor({
  businessId,
  employeeId,
  token,
}: {
  businessId: string;
  employeeId: string;
  token: string;
}) {
  const [schedule, setSchedule] = useState<DaySchedule[]>([]);
  const [blocks, setBlocks] = useState<BlockedSlot[]>();
  const [scheduleReady, setScheduleReady] = useState(false);
  const [loadingError, setLoadingError] = useState<string>();
  const [blockLoadError, setBlockLoadError] = useState<string>();
  const [scheduleAttempt, setScheduleAttempt] = useState(0);
  const [blockAttempt, setBlockAttempt] = useState(0);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [savingBlock, setSavingBlock] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error?: boolean }>();
  const [showBlockForm, setShowBlockForm] = useState(false);
  const [allDay, setAllDay] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ businessId, employeeId });
    apiFetch<WeeklyRange[]>(`/schedules?${query}`, { token, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setSchedule(groupSchedule(data));
          setScheduleReady(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoadingError("No pudimos cargar los horarios semanales.");
      });
    return () => controller.abort();
  }, [businessId, employeeId, token, scheduleAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ businessId, employeeId });
    apiFetch<BlockedSlot[]>(`/schedules/blocks?${query}`, { token, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setBlocks(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setBlockLoadError("No pudimos cargar los bloqueos.");
      });
    return () => controller.abort();
  }, [businessId, employeeId, token, blockAttempt]);

  function editDay(dayOfWeek: number, edit: (ranges: TimeRange[]) => TimeRange[]) {
    setSchedule((current) =>
      current.map((day) =>
        day.dayOfWeek === dayOfWeek ? { ...day, ranges: edit(day.ranges) } : day,
      ),
    );
  }

  async function handleSaveSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ranges = schedule.flatMap(({ dayOfWeek, ranges }) =>
      ranges.map((range) => ({ ...range, dayOfWeek })),
    );
    setSavingSchedule(true);
    setNotice(undefined);
    try {
      const saved = await apiFetch<WeeklyRange[]>(
        `/schedules/employees/${encodeURIComponent(employeeId)}`,
        {
          method: "PUT",
          token,
          body: JSON.stringify({ businessId, ranges }),
        },
      );
      setSchedule(groupSchedule(saved));
      setNotice({ message: "Disponibilidad guardada." });
    } catch (error) {
      setNotice({
        message: displayError(error, "No pudimos guardar la disponibilidad."),
        error: true,
      });
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleAddBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSavingBlock(true);
    setNotice(undefined);
    try {
      await apiFetch<BlockedSlot>("/schedules/blocks", {
        method: "POST",
        token,
        body: JSON.stringify({
          businessId,
          employeeId,
          date: fields.get("date"),
          startTime: allDay ? "00:00" : fields.get("startTime"),
          endTime: allDay || fields.get("endTime") === "00:00" ? "24:00" : fields.get("endTime"),
          reason: String(fields.get("reason") ?? "").trim(),
        }),
      });
      setBlockAttempt((attempt) => attempt + 1);
      setShowBlockForm(false);
      setAllDay(false);
      setNotice({ message: "Bloqueo guardado." });
    } catch (error) {
      setNotice({ message: displayError(error, "No pudimos guardar el bloqueo."), error: true });
    } finally {
      setSavingBlock(false);
    }
  }

  async function handleDeleteBlock(id: string) {
    setSavingBlock(true);
    setNotice(undefined);
    try {
      await apiFetch(`/schedules/blocks/${encodeURIComponent(id)}`, { method: "DELETE", token });
      setBlocks((current) => current?.filter((block) => block.id !== id));
      setNotice({ message: "Bloqueo eliminado." });
    } catch (error) {
      setNotice({ message: displayError(error, "No pudimos eliminar el bloqueo."), error: true });
    } finally {
      setSavingBlock(false);
    }
  }

  return (
    <>
      {notice && (
        <p
          role={notice.error ? "alert" : "status"}
          className={`rounded-xl border p-3 text-sm ${
            notice.error
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {notice.message}
        </p>
      )}

      <form
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm"
        onSubmit={handleSaveSchedule}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800">
            <Clock aria-hidden="true" className="h-5 w-5 text-blue-600" /> Horarios semanales
          </h2>
          <button
            type="submit"
            disabled={!scheduleReady || savingSchedule}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {savingSchedule ? "Guardando…" : "Guardar disponibilidad"}
          </button>
        </div>

        {loadingError ? (
          <p role="alert" className="text-sm text-rose-700">
            {loadingError}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setLoadingError(undefined);
                setScheduleAttempt((attempt) => attempt + 1);
              }}
            >
              Reintentar
            </button>
          </p>
        ) : !scheduleReady ? (
          <p role="status" className="text-sm text-slate-600">
            Cargando horarios…
          </p>
        ) : (
          <fieldset disabled={savingSchedule} className="space-y-2">
            <legend className="sr-only">Horarios semanales</legend>
            {schedule.map((day) => (
              <div
                key={day.dayOfWeek}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 sm:px-4 py-3 sm:flex-row sm:items-start"
              >
                <label className="flex sm:w-40 shrink-0 items-center gap-2 py-2 text-sm font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={day.ranges.length > 0}
                    onChange={(event) => {
                      const active = event.target.checked;
                      editDay(day.dayOfWeek, () =>
                        active ? [{ startTime: "", endTime: "" }] : [],
                      );
                    }}
                    className="accent-blue-600"
                  />
                  {day.name}
                </label>
                {day.ranges.length === 0 ? (
                  <p className="py-2 text-sm text-slate-500">Día libre</p>
                ) : (
                  <div className="space-y-2">
                    {day.ranges.map(({ startTime, endTime }, index) => (
                      <div key={index} className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          Desde
                          <input
                            type="time"
                            required
                            aria-label={`${day.name}, inicio de franja ${index + 1}`}
                            value={startTime}
                            onChange={(event) => {
                              const value = event.target.value;
                              editDay(day.dayOfWeek, (ranges) =>
                                ranges.map((range, i) =>
                                  i === index ? { ...range, startTime: value } : range,
                                ),
                              );
                            }}
                            className={inputClass}
                          />
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          Hasta
                          <input
                            type="time"
                            required
                            aria-label={`${day.name}, fin de franja ${index + 1}`}
                            value={endTime === "24:00" ? "00:00" : endTime}
                            onChange={(event) => {
                              const value =
                                event.target.value === "00:00" ? "24:00" : event.target.value;
                              editDay(day.dayOfWeek, (ranges) =>
                                ranges.map((range, i) =>
                                  i === index ? { ...range, endTime: value } : range,
                                ),
                              );
                            }}
                            className={inputClass}
                          />
                        </label>
                        <button
                          type="button"
                          aria-label={`Eliminar franja ${index + 1} del ${day.name}`}
                          onClick={() =>
                            editDay(day.dayOfWeek, (ranges) => ranges.filter((_, i) => i !== index))
                          }
                          className="rounded-lg p-2 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        editDay(day.dayOfWeek, (ranges) => [
                          ...ranges,
                          { startTime: "", endTime: "" },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      <Plus aria-hidden="true" className="h-4 w-4" /> Agregar franja
                    </button>
                  </div>
                )}
              </div>
            ))}
          </fieldset>
        )}
      </form>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800">
            <CalendarX aria-hidden="true" className="h-5 w-5 text-rose-600" /> Bloqueos de agenda
          </h2>
          <button
            type="button"
            onClick={() => setShowBlockForm(true)}
            disabled={showBlockForm}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            <Plus aria-hidden="true" className="h-4 w-4" /> Agregar bloqueo
          </button>
        </div>

        {showBlockForm && (
          <form
            onSubmit={handleAddBlock}
            className="rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <fieldset disabled={savingBlock} className="space-y-3">
              <legend className="sr-only">Nuevo bloqueo</legend>
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid gap-1 text-xs font-medium text-slate-700">
                  Fecha
                  <input type="date" name="date" required className={inputClass} />
                </label>
                {!allDay && (
                  <>
                    <label className="grid gap-1 text-xs font-medium text-slate-700">
                      Desde
                      <input
                        type="time"
                        name="startTime"
                        required
                        defaultValue="12:00"
                        className={inputClass}
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-medium text-slate-700">
                      Hasta
                      <input
                        type="time"
                        name="endTime"
                        required
                        defaultValue="14:00"
                        className={inputClass}
                      />
                    </label>
                  </>
                )}
                <label className="flex items-center gap-2 py-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(event) => setAllDay(event.target.checked)}
                    className="accent-blue-600"
                  />
                  Día completo
                </label>
              </div>
              <label className="grid gap-1 text-xs font-medium text-slate-700">
                Motivo (opcional)
                <input name="reason" className={`${inputClass} w-full min-w-0`} />
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowBlockForm(false);
                    setAllDay(false);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"
                >
                  {savingBlock ? "Guardando…" : "Guardar bloqueo"}
                </button>
              </div>
            </fieldset>
          </form>
        )}

        {blockLoadError ? (
          <p role="alert" className="text-sm text-rose-700">
            {blockLoadError}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setBlockLoadError(undefined);
                setBlockAttempt((attempt) => attempt + 1);
              }}
            >
              Reintentar
            </button>
          </p>
        ) : !blocks ? (
          <p role="status" className="text-sm text-slate-600">
            Cargando bloqueos…
          </p>
        ) : blocks.length === 0 ? (
          <p className="text-sm text-slate-600">No hay bloqueos guardados.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {blocks.map(({ id, date, startTime, endTime, reason }) => (
              <li
                key={id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-800">
                    <time dateTime={date}>{date.split("-").reverse().join("/")}</time>
                    <span className="ml-2 text-xs font-medium text-slate-600">
                      {startTime === "00:00" && ["23:59", "24:00"].includes(endTime)
                        ? "Día completo"
                        : `${startTime} a ${endTime}`}
                    </span>
                  </p>
                  {reason && <p className="mt-1 break-words text-xs text-slate-600">{reason}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteBlock(id)}
                  disabled={savingBlock}
                  aria-label={`Eliminar bloqueo de ${date}`}
                  className="rounded-lg p-2 text-slate-500 hover:bg-rose-100 hover:text-rose-700 disabled:opacity-50"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
