export const salonPaymentMethods = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta", label: "Tarjeta" },
  { value: "transferencia", label: "Transferencia" },
] as const;

export type SalonPaymentMethod = (typeof salonPaymentMethods)[number]["value"];

export function paymentLabel(method: string | null | undefined) {
  return salonPaymentMethods.find(({ value }) => method === value)?.label;
}

const salonClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Argentina/Cordoba",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function salonAppointmentEnded(
  date: string | undefined,
  endTime: string | undefined,
  now = new Date(),
) {
  return Boolean(date && endTime && `${date} ${endTime}` <= salonClock.format(now));
}
