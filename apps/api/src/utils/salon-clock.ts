const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Argentina/Cordoba",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function salonLocalMinute(now: Date) {
  return clock.format(now);
}

export function appointmentHasEnded(
  { date, endTime }: { date: string; endTime: string },
  now = new Date(),
) {
  return `${date} ${endTime}` <= salonLocalMinute(now);
}
