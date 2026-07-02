import type { Booking, BusinessProfile, Slot, Weekday } from "./types";

export const WEEKDAYS: readonly Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function weekdayOf(dateStr: string): Weekday {
  return WEEKDAYS[new Date(`${dateStr}T00:00:00Z`).getUTCDay()];
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function addMinutes(iso: string, minutes: number): string {
  const d = new Date(`${iso}:00Z`);
  return new Date(d.getTime() + minutes * 60_000).toISOString().slice(0, 16);
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function freeSlotsForDay(
  profile: BusinessProfile,
  bookings: Booking[],
  serviceId: string,
  dateStr: string,
  nowIso: string,
): Slot[] {
  const service = profile.services.find((s) => s.id === serviceId);
  if (!service) throw new Error("UNKNOWN_SERVICE");
  const hours = profile.hours[weekdayOf(dateStr)];
  if (!hours) return [];

  const dayStart = `${dateStr}T${hours.open}`;
  const dayEnd = `${dateStr}T${hours.close}`;
  const slots: Slot[] = [];
  for (let start = dayStart; addMinutes(start, service.durationMinutes) <= dayEnd; start = addMinutes(start, service.durationMinutes)) {
    const end = addMinutes(start, service.durationMinutes);
    if (start < nowIso) continue;
    const blocked = bookings.some((b) => overlaps(start, end, b.start, b.end));
    if (!blocked) slots.push({ start, end });
  }
  return slots;
}

export function freeSlots(
  profile: BusinessProfile,
  bookings: Booking[],
  serviceId: string,
  fromDate: string,
  days: number,
  nowIso: string,
): Slot[] {
  const out: Slot[] = [];
  for (let i = 0; i < days; i++) {
    out.push(...freeSlotsForDay(profile, bookings, serviceId, addDays(fromDate, i), nowIso));
  }
  return out;
}
