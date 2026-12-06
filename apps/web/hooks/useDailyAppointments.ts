"use client";

import { useEffect, useState } from "react";
import type { Appointment, AppointmentStatus } from "../types/appointment";
import { AppointmentsService, formatDateToYYYYMMDD } from "../lib/appointments-service";

export interface UseDailyAppointmentsOptions {
  token?: string | null;
  employeeId?: string;
  status?: AppointmentStatus | string;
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
  const { token, employeeId, status } = options ?? {};
  const key = JSON.stringify([localId, dateKey, employeeId, status]);
  const [result, setResult] = useState<AppointmentResult | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!localId || !token) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      if (!localId || !token) return;
      try {
        const appointments = await AppointmentsService.list(
          localId,
          token,
          { date: dateKey, employeeId },
          controller.signal,
        );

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
  }, [dateKey, employeeId, key, localId, revision, status, token]);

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
