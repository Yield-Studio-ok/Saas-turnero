export interface TimeSlot {
  startTime: string;
  endTime: string;
}

type MinuteRange = { start: number; end: number };

export function timeToMinutes(time: string): number {
  if (time === "24:00") return 24 * 60;
  if (!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
}

export function bookingDayOfWeek(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const day = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return NaN;
  return day.getUTCDay();
}

function toMinuteRange(slot: TimeSlot): MinuteRange {
  return { start: timeToMinutes(slot.startTime), end: timeToMinutes(slot.endTime) };
}

export function isTimeRange(slot: TimeSlot): boolean {
  const { start, end } = toMinuteRange(slot);
  return slot.startTime.length === 5 && slot.endTime.length === 5 && start < end;
}

function mergeRanges(slots: TimeSlot[]): MinuteRange[] {
  const sorted = slots
    .map(toMinuteRange)
    .filter(({ start, end }) => start < end)
    .sort((a, b) => a.start - b.start);
  const merged: MinuteRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && last.end >= range.start) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push(range);
    }
  }
  return merged;
}

interface Availability {
  workingHours: TimeSlot[];
  appointments: TimeSlot[];
  blocks?: TimeSlot[];
}

export function getFreeRanges({
  workingHours,
  appointments,
  blocks = [],
}: Availability): TimeSlot[] {
  let freeRanges = mergeRanges(workingHours);
  const busyRanges = mergeRanges([
    ...appointments,
    ...blocks.map((block) =>
      block.startTime === "00:00" && block.endTime === "23:59"
        ? { startTime: "00:00", endTime: "24:00" }
        : block,
    ),
  ]);

  for (const busy of busyRanges) {
    freeRanges = freeRanges.flatMap((free) => {
      if (busy.end <= free.start || busy.start >= free.end) return [free];
      return [
        { start: free.start, end: Math.min(free.end, busy.start) },
        { start: Math.max(free.start, busy.end), end: free.end },
      ].filter(({ start, end }) => start < end);
    });
  }
  return freeRanges.map(({ start, end }) => ({
    startTime: minutesToTime(start),
    endTime: minutesToTime(end),
  }));
}

export function canBookTimeSlot(slot: TimeSlot, availability: Availability): boolean {
  if (!isTimeRange(slot)) return false;
  return getFreeRanges(availability).some(
    (free) => free.startTime <= slot.startTime && slot.endTime <= free.endTime,
  );
}

interface AvailabilityEngineOptions extends Availability {
  serviceDuration: number;
  slotInterval?: number;
}

export function calculateAvailableSlots({
  serviceDuration,
  slotInterval = serviceDuration,
  ...availability
}: AvailabilityEngineOptions): TimeSlot[] {
  if (
    !Number.isInteger(serviceDuration) ||
    serviceDuration <= 0 ||
    !Number.isInteger(slotInterval) ||
    slotInterval <= 0
  )
    return [];

  const availableSlots: TimeSlot[] = [];
  for (const free of getFreeRanges(availability)) {
    const { start, end } = toMinuteRange(free);
    for (let slotStart = start; slotStart + serviceDuration <= end; slotStart += slotInterval) {
      availableSlots.push({
        startTime: minutesToTime(slotStart),
        endTime: minutesToTime(slotStart + serviceDuration),
      });
    }
  }
  return availableSlots;
}
