"use client";

import { useEffect, useState } from "react";
import { agendaWeek } from "../lib/agenda-day";
import type { Appointment, AppointmentStatus } from "../types/appointment";
import { AppointmentsService, formatDateToYYYYMMDD } from "../lib/appointments-service";

export interface UseDailyAppointmentsOptions {
  token?: string | null;
  employeeId?: string;
  status?: AppointmentStatus | string;
  week?: boolean;
}

export interface UseDailyAppointmentsReturn {
  appointments: Appointment[];
  loading: boolean;
  error: Error | null;
  dateKey: string;
  refresh: () => void;
}

type AppointmentResult = {
  key: string;
  token: string;
  appointments: Appointment[];
  error: Error | null;
};

const REFRESH_INTERVAL_MS = 30_000;

/** Consulta los turnos del día dentro del alcance de la sesión autenticada. */
export function useDailyAppointments(
  localId: string | null | undefined,
  date: string | Date = new Date(),
  options?: UseDailyAppointmentsOptions,
): UseDailyAppointmentsReturn {
  const dateKey = formatDateToYYYYMMDD(date);
  const { token, employeeId, status, week } = options ?? {};
  const queryDate = week
    ? formatDateToYYYYMMDD(agendaWeek(new Date(`${dateKey}T12:00:00`))[0])
    : dateKey;
  const key = JSON.stringify([localId, queryDate, employeeId, status, week]);
  const [result, setResult] = useState<AppointmentResult | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!localId || !token) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      if (!localId || !token) return;
      try {
        const dates = week
          ? agendaWeek(new Date(`${queryDate}T12:00:00`)).map(formatDateToYYYYMMDD)
          : [queryDate];
        const appointments = (
          await Promise.all(
            dates.map((date) =>
              AppointmentsService.list(localId, token, { date, employeeId }, controller.signal),
            ),
          )
        ).flat();

        if (controller.signal.aborted) return;
        setResult({
          key,
          token,
          appointments: status ? appointments.filter((a) => a.status === status) : appointments,
          error: null,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setResult({
          key,
          token,
          appointments: [],
          error: error instanceof Error ? error : new Error(String(error)),
        });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, REFRESH_INTERVAL_MS);
      }
    }

    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [employeeId, key, localId, queryDate, revision, status, token, week]);

  const current = result?.key === key && result.token === token ? result : null;

  return {
    appointments: current?.appointments ?? [],
    loading: Boolean(localId && token && !current),
    error: current?.error ?? null,
    dateKey,
    refresh: () => setRevision((previous) => previous + 1),
  };
}

export default useDailyAppointments;
