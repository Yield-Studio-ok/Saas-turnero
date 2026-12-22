import {
  collection,
  doc,
  query,
  where,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  type Unsubscribe,
  type QueryDocumentSnapshot,
  type DocumentData,
} from "firebase/firestore";
import { db } from "./firebase";
import { apiFetch } from "./api";
import type {
  Appointment,
  AppointmentFilterOptions,
  AppointmentStatus,
  CreateAppointmentInput,
} from "../types/appointment";

/**
 * Normaliza una fecha (objeto Date o string) al formato YYYY-MM-DD.
 */
export function formatDateToYYYYMMDD(date: Date | string = new Date()): string {
  if (typeof date === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return date;
    }
    const parsed = new Date(date);
    if (!isNaN(parsed.getTime())) {
      date = parsed;
    } else {
      return date;
    }
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Calcula la hora de finalización (HH:mm) según hora de inicio y duración en minutos.
 */
export function calculateEndTime(startTime: string, durationMinutes: number = 30): string {
  const parts = startTime.split(":");
  const hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  const totalMinutes = hours * 60 + minutes + durationMinutes;
  const endHours = Math.floor(totalMinutes / 60) % 24;
  const endMins = totalMinutes % 60;
  return `${String(endHours).padStart(2, "0")}:${String(endMins).padStart(2, "0")}`;
}

/**
 * Transforma un QueryDocumentSnapshot de Firestore en un objeto Appointment tipado.
 */
function mapDocToAppointment(
  docSnap: QueryDocumentSnapshot<DocumentData>,
  localId: string,
): Appointment {
  const data = docSnap.data();
  const duration = typeof data.duration === "number" ? data.duration : 30;
  const startTime = data.startTime || "09:00";
  const endTime = data.endTime || calculateEndTime(startTime, duration);

  return {
    id: docSnap.id,
    tenantId: data.tenantId || localId,
    localId: data.localId || data.tenantId || localId,
    employeeId: data.employeeId || "",
    serviceId: data.serviceId || "",
    serviceName: data.serviceName || "",
    employeeName: data.employeeName || "",
    date: data.date || "",
    startTime,
    endTime,
    duration,
    status: (data.status as AppointmentStatus) || "confirmed",
    customerName: data.customerName || data.clientName || "",
    customerPhone: data.customerPhone || data.clientPhone || "",
    customerEmail: data.customerEmail || data.clientEmail || "",
    price: data.price,
    notes: data.notes || "",
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

/**
 * Suscribe un listener en tiempo real (onSnapshot) a la colección de turnos del día para un local.
 *
 * Ruta en Firestore: `tenants/{localId}/appointments`
 * Filtro: `where("date", "==", targetDate)`
 *
 * @param localId Identificador único del local/tenant.
 * @param date Fecha a consultar (Date o string "YYYY-MM-DD").
 * @param onUpdate Callback invocado cada vez que se emiten cambios en tiempo real.
 * @param onError Callback opcional para captura de errores.
 * @returns Función `Unsubscribe` para cancelar la suscripción.
 */
export function subscribeToDailyAppointments(
  localId: string,
  date: string | Date = new Date(),
  onUpdate: (appointments: Appointment[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!localId) {
    onUpdate([]);
    return () => {};
  }

  const dateKey = formatDateToYYYYMMDD(date);
  const appointmentsRef = collection(db, "tenants", localId, "appointments");
  const q = query(appointmentsRef, where("date", "==", dateKey));

  return onSnapshot(
    q,
    (snapshot) => {
      const appointments: Appointment[] = snapshot.docs.map((docSnap) =>
        mapDocToAppointment(docSnap, localId),
      );

      // Ordenar cronológicamente por hora de inicio
      appointments.sort((a, b) => a.startTime.localeCompare(b.startTime));

      onUpdate(appointments);
    },
    (err) => {
      const error = err instanceof Error ? err : new Error(String(err));
      if (onError) {
        onError(error);
      } else {
        console.error(
          `[subscribeToDailyAppointments] Error onSnapshot for tenant ${localId} on ${dateKey}:`,
          error,
        );
      }
    },
  );
}

/**
 * Suscripción con filtros flexibles opcionales (empleado, estado, rango).
 */
export function subscribeToAppointments(
  localId: string,
  options: AppointmentFilterOptions,
  onUpdate: (appointments: Appointment[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!localId) {
    onUpdate([]);
    return () => {};
  }

  const appointmentsRef = collection(db, "tenants", localId, "appointments");
  let q = query(appointmentsRef);

  if (options.date) {
    const dateKey = formatDateToYYYYMMDD(options.date);
    q = query(appointmentsRef, where("date", "==", dateKey));
  }

  return onSnapshot(
    q,
    (snapshot) => {
      let appointments: Appointment[] = snapshot.docs.map((docSnap) =>
        mapDocToAppointment(docSnap, localId),
      );

      if (options.employeeId) {
        appointments = appointments.filter((appt) => appt.employeeId === options.employeeId);
      }

      if (options.status) {
        appointments = appointments.filter((appt) => appt.status === options.status);
      }

      appointments.sort((a, b) => a.startTime.localeCompare(b.startTime));
      onUpdate(appointments);
    },
    (err) => {
      const error = err instanceof Error ? err : new Error(String(err));
      if (onError) {
        onError(error);
      } else {
        console.error(`[subscribeToAppointments] Error for tenant ${localId}:`, error);
      }
    },
  );
}

/**
 * Actualiza el estado de un turno en Firestore.
 */
export async function updateAppointmentStatus(
  localId: string,
  appointmentId: string,
  status: AppointmentStatus | string,
): Promise<void> {
  const appointmentDocRef = doc(db, "tenants", localId, "appointments", appointmentId);
  await updateDoc(appointmentDocRef, {
    status,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Marca un turno como cancelado en Firestore (Ticket 21 compatibility).
 */
export async function cancelAppointment(localId: string, appointmentId: string): Promise<void> {
  await updateAppointmentStatus(localId, appointmentId, "cancelled");
}

/**
 * DTO para la creación transaccional de turnos en el backend (POST /appointments - Ticket 28 / Ticket 22).
 */
export interface CreateAppointmentDto {
  businessId?: string;
  serviceId: string;
  serviceName?: string;
  employeeId: string;
  employeeName?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  notes?: string;
  status?: string;
  duration?: number;
  price?: number;
  /** @deprecated Utilizar businessId. Nunca se envía al backend para evitar rechazos 400. */
  localId?: string;
}

type ApiAppointment = {
  id: string;
  businessId: string;
  employeeId: string;
  serviceId: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  expectedPaymentMethod?: string | null;
  actualPaymentMethod?: string | null;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  service: { name: string; duration: number; price: number };
  employee: { name: string };
  effectiveDuration?: number;
  effectivePrice?: number;
};

type StaffMember = { id: string; name: string };

function durationFromRange(startTime: string, endTime: string): number | undefined {
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => !Number.isFinite(n))) return undefined;
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff > 0 ? diff : undefined;
}

/**
 * Servicio cliente para comunicación con los endpoints de turnos en el backend NestJS (Ticket 28 y 21).
 */
export class AppointmentsService {
  static async list(
    businessId: string,
    token: string,
    filters: { date?: string; employeeId?: string } = {},
    signal?: AbortSignal,
  ): Promise<Appointment[]> {
    const searchParams = new URLSearchParams({ businessId });
    if (filters.date) searchParams.set("date", filters.date);
    if (filters.employeeId) searchParams.set("employeeId", filters.employeeId);
    const data = await apiFetch<ApiAppointment[]>(`/appointments?${searchParams}`, {
      token,
      signal,
    });
    return data.map((appointment) => ({
      ...appointment,
      localId: appointment.businessId,
      tenantId: appointment.businessId,
      employeeName: appointment.employee.name,
      serviceName: appointment.service.name,
      duration:
        appointment.effectiveDuration ??
        durationFromRange(appointment.startTime, appointment.endTime) ??
        appointment.service.duration,
      price: appointment.effectivePrice ?? appointment.service.price,
      customerPhone: appointment.customerPhone ?? undefined,
      expectedPaymentMethod: appointment.expectedPaymentMethod,
      actualPaymentMethod: appointment.actualPaymentMethod,
      notes: appointment.notes ?? undefined,
    }));
  }

  static listStaff(businessId: string, token: string, signal?: AbortSignal) {
    const searchParams = new URLSearchParams({ businessId });
    return apiFetch<StaffMember[]>(`/appointments/staff?${searchParams}`, { token, signal });
  }

  /**
   * Invoca el endpoint transaccional del backend para crear un turno (POST /appointments - Ticket 28 / Ticket 22).
   * Valida disponibilidad mediante el motor y asegura persistencia atómica en la base de datos.
   */
  static async create(
    dto: CreateAppointmentDto,
    token?: string,
    mode: "customer" | "staff" = "customer",
  ): Promise<{ id: string }> {
    const businessId = dto.businessId || dto.localId;
    if (!businessId) {
      throw new Error("businessId es requerido para crear una reserva");
    }

    if (!dto.serviceId || !dto.employeeId) {
      throw new Error("Seleccioná un servicio y un profesional para crear la reserva");
    }
    if (mode === "staff" && !token) {
      throw new Error("Iniciá sesión para crear un turno desde la agenda");
    }

    // Aseguramos que el payload contenga únicamente businessId y campos válidos aceptados por el backend.
    // NUNCA incluir 'localId' para evitar rechazos 400 por validación estricta (forbidNonWhitelisted).
    const payload: Record<string, any> = {
      businessId,
      serviceId: dto.serviceId,
      employeeId: dto.employeeId,
      date: dto.date,
      startTime: dto.startTime,
      endTime: dto.endTime,
      customerName: dto.customerName,
      customerEmail: dto.customerEmail,
    };

    if (dto.serviceName) {
      payload.serviceName = dto.serviceName;
    }
    if (dto.employeeName) {
      payload.employeeName = dto.employeeName;
    }
    if (dto.customerPhone !== undefined && dto.customerPhone !== null && dto.customerPhone !== "") {
      payload.customerPhone = dto.customerPhone;
    }
    if (dto.notes !== undefined && dto.notes !== null && dto.notes !== "") {
      payload.notes = dto.notes;
    }
    if (dto.status !== undefined && dto.status !== null) {
      payload.status = dto.status;
    }
    if (dto.duration !== undefined && dto.duration !== null) {
      payload.duration = Number(dto.duration);
    }
    if (dto.price !== undefined && dto.price !== null) {
      payload.price = Number(dto.price);
    }

    return apiFetch<{ id: string }>(mode === "staff" ? "/appointments/staff" : "/appointments", {
      method: "POST",
      body: JSON.stringify(payload),
      token,
    });
  }

  /**
   * Cancela un turno por ID a través del backend (PATCH /appointments/:id/cancel - Ticket 21).
   */
  static async cancel(id: string, token: string, reason?: string) {
    return apiFetch<{ id: string }>(`/appointments/${encodeURIComponent(id)}/cancel`, {
      method: "PATCH",
      body: JSON.stringify(reason ? { reason } : {}),
      token,
    });
  }

  /**
   * Completa un turno por ID (PATCH /appointments/:id/complete - Ticket 6 Epic 3).
   */
  static async complete(
    id: string,
    payload: { status: string; paidAmount: number; tip?: number; actualPaymentMethod: string },
    token: string,
  ) {
    return apiFetch<{ id: string }>(`/appointments/${encodeURIComponent(id)}/complete`, {
      method: "PATCH",
      body: JSON.stringify(payload),
      token,
    });
  }

  /**
   * Obtiene la información de un turno por ID (GET /appointments/:id).
   */
  static async getById(id: string, token: string) {
    return apiFetch(`/appointments/${encodeURIComponent(id)}`, { token });
  }
}

/**
 * Crea un nuevo turno conectando a la función transaccional del backend (POST /appointments - Ticket 22).
 * Envía únicamente el DTO limpio al backend sin propiedades espurias ('localId') ni fallbacks bloqueantes
 * a Firestore, evitando cuelgues por timeout de socket de 5 minutos.
 */
export async function createAppointment(
  localId: string,
  input: CreateAppointmentInput,
  token?: string,
  mode: "customer" | "staff" = "customer",
): Promise<string> {
  const duration = input.duration ?? 30;
  const date = formatDateToYYYYMMDD(input.date);
  const endTime = input.endTime || calculateEndTime(input.startTime, duration);
  const email =
    input.customerEmail?.trim() ||
    `${input.customerPhone?.replace(/\D/g, "") || "cliente"}@notificaciones.local`;

  const businessId = input.localId || localId;

  const dto: CreateAppointmentDto = {
    businessId,
    serviceId: input.serviceId,
    serviceName: input.serviceName,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    date,
    startTime: input.startTime,
    endTime,
    customerName: input.customerName,
    customerEmail: email,
    customerPhone: input.customerPhone,
    notes: input.notes,
    status: input.status || "confirmed",
    duration,
    price: input.price,
  };

  const result = await AppointmentsService.create(dto, token, mode);
  if (!result?.id) {
    throw new Error("La API no confirmó la reserva");
  }

  return result.id;
}
