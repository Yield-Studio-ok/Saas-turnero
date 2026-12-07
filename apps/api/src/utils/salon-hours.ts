import type { Prisma } from "@prisma/client";
import { isTimeRange, type TimeSlot } from "./availability.engine";

export function salonHours(openingTime?: string | null, closingTime?: string | null) {
  if (!openingTime || !closingTime) return;
  const range = { startTime: openingTime, endTime: closingTime };
  if (isTimeRange(range)) return range;
}

export async function getSalonHours(db: Prisma.TransactionClient, businessId: string) {
  const business = await db.business.findUnique({
    where: { id: businessId },
    select: { openingTime: true, closingTime: true },
  });
  return salonHours(business?.openingTime, business?.closingTime);
}

export function clipToSalonHours(ranges: TimeSlot[], hours?: TimeSlot): TimeSlot[] {
  if (!hours) return ranges;
  return ranges
    .map(({ startTime, endTime }) => ({
      startTime: startTime > hours.startTime ? startTime : hours.startTime,
      endTime: endTime < hours.endTime ? endTime : hours.endTime,
    }))
    .filter(isTimeRange);
}
