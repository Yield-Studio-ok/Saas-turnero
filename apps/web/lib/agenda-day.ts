export function agendaWeek(date: Date): Date[] {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return day;
  });
}

function parseTime(value?: string) {
  if (!value || !/^(?:(?:[01]?\d|2[0-3]):[0-5]\d|24:00)$/.test(value)) return NaN;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

export function formatAgendaTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function agendaDayRange(
  openHours: string | undefined,
  appointments: { horaInicio: number; duracion: number }[],
) {
  const [from, to] =
    openHours
      ?.trim()
      .split(/\s*[-–]\s*/)
      .map(parseTime) ?? [];
  const opening = from < to ? from : 9 * 60;
  const closing = from < to ? to : 20 * 60;
  const times = appointments.map(({ horaInicio, duracion }) => ({
    start: Math.round(horaInicio * 60),
    end: Math.round((horaInicio + duracion) * 60),
  }));
  return {
    start: Math.min(opening, ...times.map(({ start }) => start)),
    end: Math.max(closing, ...times.map(({ end }) => end)),
  };
}

export function agendaDaySlots(start: number, end: number): number[] {
  const firstHalfHour = Math.ceil(start / 30) * 30;
  const count = Math.max(0, Math.ceil((end - firstHalfHour) / 30));
  return [
    ...new Set([
      start,
      ...Array.from({ length: count }, (_, index) => firstHalfHour + index * 30),
      end,
    ]),
  ];
}
