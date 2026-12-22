import type { Prisma } from "@prisma/client";

export const reminderLeadMs = 24 * 60 * 60 * 1000;

export function appointmentStart(date: string, time: string) {
  return new Date(`${date}T${time}:00-03:00`);
}

export function normalizeWhatsAppPhone(value?: string | null) {
  const phone = value
    ?.trim()
    .replace(/[\s().-]/g, "")
    .replace(/^00/, "+");
  return phone && /^(?:\+[1-9]\d{7,14}|54\d{10,11})$/.test(phone)
    ? phone.replace(/^\+/, "")
    : undefined;
}

export function reminderDueAt(start: Date, now = new Date()) {
  const reminder = new Date(start.getTime() - reminderLeadMs);
  // Keep a pending reminder adjustable if a short-notice booking moves to a later day.
  return reminder <= now ? start : reminder;
}

export function enqueueWhatsAppNotifications(
  tx: Prisma.TransactionClient,
  appointment: { id: string; date: string; startTime: string },
) {
  const now = new Date();
  const start = appointmentStart(appointment.date, appointment.startTime);
  if (start <= now) return;
  return tx.appointmentNotification.createMany({
    data: [
      { appointmentId: appointment.id, kind: "confirmation", dueAt: now },
      { appointmentId: appointment.id, kind: "reminder", dueAt: reminderDueAt(start, now) },
    ],
    skipDuplicates: true,
  });
}
