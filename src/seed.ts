import { addDays, addMinutes, freeSlotsForDay, weekdayOf } from "./slots";
import type { Booking, BusinessProfile } from "./types";

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUSTOMER_NAMES = ["Anna K.", "Marcus T.", "Sofia L.", "James P.", "Nina R.", "Oliver W.", "Maya S.", "Leo B."];

function minutesBetween(a: string, b: string): number {
  return Number(b.slice(0, 2)) * 60 + Number(b.slice(3)) - (Number(a.slice(0, 2)) * 60 + Number(a.slice(3)));
}

export function seedBookings(
  profile: BusinessProfile,
  slug: string,
  fromDate: string,
  days: number,
  nowIso: string,
): Booking[] {
  const rand = mulberry32(hashString(slug));
  const bookings: Booking[] = [];
  const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];

  const add = (serviceId: string, start: string) => {
    const service = profile.services.find((s) => s.id === serviceId)!;
    bookings.push({
      id: `seed-${start}`,
      serviceId,
      serviceName: service.name,
      start,
      end: addMinutes(start, service.durationMinutes),
      customerName: pick(CUSTOMER_NAMES),
      seeded: true,
    });
  };

  // one fully-booked afternoon stretch (15:00 → 18:00 or close) on the first open day
  const shortest = [...profile.services].sort((a, b) => a.durationMinutes - b.durationMinutes)[0];
  for (let i = 0; i < days; i++) {
    const day = addDays(fromDate, i);
    const hours = profile.hours[weekdayOf(day)];
    if (!hours) continue;
    const blockEnd = hours.close < "18:00" ? hours.close : "18:00";
    let t = hours.open > "15:00" ? hours.open : "15:00";
    while (addMinutes(`${day}T${t}`, shortest.durationMinutes).slice(11) <= blockEnd &&
           addMinutes(`${day}T${t}`, shortest.durationMinutes).slice(0, 10) === day) {
      add(shortest.id, `${day}T${t}`);
      t = addMinutes(`${day}T${t}`, shortest.durationMinutes).slice(11);
    }
    break; // only the first open day
  }

  // fill each open day to ~50% occupancy
  for (let i = 0; i < days; i++) {
    const day = addDays(fromDate, i);
    const hours = profile.hours[weekdayOf(day)];
    if (!hours) continue;
    const openMins = minutesBetween(hours.open, hours.close);
    const booked = () => bookings
      .filter((b) => b.start.startsWith(day))
      .reduce((acc, b) => acc + minutesBetween(b.start.slice(11), b.end.slice(0, 10) === day ? b.end.slice(11) : hours.close), 0);
    let guard = 0;
    while (booked() / openMins < 0.5 && guard++ < 40) {
      const service = pick(profile.services);
      let slots = freeSlotsForDay(profile, bookings, service.id, day, nowIso);
      let chosen = service;
      if (slots.length === 0) {
        chosen = shortest;
        slots = freeSlotsForDay(profile, bookings, chosen.id, day, nowIso);
        if (slots.length === 0) break;
      }
      add(chosen.id, pick(slots).start);
    }
  }

  return bookings.sort((a, b) => (a.start < b.start ? -1 : 1));
}
