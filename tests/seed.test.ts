// tests/seed.test.ts
import { describe, expect, it } from "vitest";
import { seedBookings } from "../src/seed";
import { freeSlotsForDay, overlaps, weekdayOf, addDays } from "../src/slots";
import type { BusinessProfile } from "../src/types";

const profile: BusinessProfile = {
  name: "Sunny Court Tennis",
  description: "test",
  services: [
    { id: "court-1h", name: "Court rental (1h)", durationMinutes: 60, price: "$30" },
    { id: "lesson", name: "Private lesson", durationMinutes: 60, price: "$70" },
  ],
  hours: {
    mon: { open: "08:00", close: "20:00" }, tue: { open: "08:00", close: "20:00" },
    wed: { open: "08:00", close: "20:00" }, thu: { open: "08:00", close: "20:00" },
    fri: { open: "08:00", close: "20:00" }, sat: { open: "09:00", close: "18:00" },
    sun: null,
  },
};
const FROM = "2026-07-06";
const NOW = "2026-07-06T00:00";

describe("seedBookings", () => {
  it("is deterministic per slug", () => {
    const a = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    const b = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    expect(a).toEqual(b);
    const c = seedBookings(profile, "other-slug-ffff", FROM, 7, NOW);
    expect(JSON.stringify(c)).not.toEqual(JSON.stringify(a));
  });

  it("produces no overlapping bookings, all inside business hours, all seeded", () => {
    const bookings = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    expect(bookings.length).toBeGreaterThan(10);
    for (const b of bookings) {
      expect(b.seeded).toBe(true);
      const hours = profile.hours[weekdayOf(b.start.slice(0, 10))]!;
      expect(b.start.slice(11) >= hours.open).toBe(true);
      expect(b.end.slice(0, 10) === b.start.slice(0, 10) && b.end.slice(11) <= hours.close).toBe(true);
      for (const other of bookings) {
        if (other.id === b.id) continue;
        expect(overlaps(b.start, b.end, other.start, other.end)).toBe(false);
      }
    }
  });

  it("roughly half-books each open day (30-70% occupancy)", () => {
    const bookings = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    for (let i = 0; i < 6; i++) { // mon..sat open
      const day = addDays(FROM, i);
      const mins = bookings.filter((b) => b.start.startsWith(day))
        .reduce((acc, b) => acc + (new Date(`${b.end}:00Z`).getTime() - new Date(`${b.start}:00Z`).getTime()) / 60000, 0);
      const hours = profile.hours[weekdayOf(day)]!;
      const openMins = (Number(hours.close.slice(0, 2)) * 60 + Number(hours.close.slice(3))) -
                       (Number(hours.open.slice(0, 2)) * 60 + Number(hours.open.slice(3)));
      expect(mins / openMins).toBeGreaterThanOrEqual(0.3);
      expect(mins / openMins).toBeLessThanOrEqual(0.75);
    }
  });

  it("fully books an afternoon stretch on the first open day", () => {
    const bookings = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    // 15:00-18:00 on day 1 must have zero free slots for the shortest service
    const free = freeSlotsForDay(profile, bookings, "court-1h", FROM, NOW)
      .filter((s) => s.start >= `${FROM}T15:00` && s.end <= `${FROM}T18:00`);
    expect(free).toHaveLength(0);
  });

  it("reaches ≥30% occupancy on every open day with mixed-duration services (30 and 120 min)", () => {
    const mixedProfile: BusinessProfile = {
      name: "Mixed Salon",
      description: "test",
      services: [
        { id: "quick", name: "Quick cut", durationMinutes: 30, price: "$20" },
        { id: "long", name: "Full treatment", durationMinutes: 120, price: "$80" },
      ],
      hours: {
        mon: { open: "09:00", close: "18:00" },
        tue: { open: "09:00", close: "18:00" },
        wed: { open: "09:00", close: "18:00" },
        thu: { open: "09:00", close: "18:00" },
        fri: { open: "09:00", close: "18:00" },
        sat: null,
        sun: null,
      },
    };
    const bookings = seedBookings(mixedProfile, "mixed-salon-test1", FROM, 5, NOW);
    // check each of the 5 open weekdays
    for (let i = 0; i < 5; i++) {
      const day = addDays(FROM, i);
      const hours = mixedProfile.hours[weekdayOf(day)]!;
      const openMins = (Number(hours.close.slice(0, 2)) * 60 + Number(hours.close.slice(3))) -
                       (Number(hours.open.slice(0, 2)) * 60 + Number(hours.open.slice(3)));
      const mins = bookings
        .filter((b) => b.start.startsWith(day))
        .reduce((acc, b) => acc + (new Date(`${b.end}:00Z`).getTime() - new Date(`${b.start}:00Z`).getTime()) / 60000, 0);
      expect(mins / openMins).toBeGreaterThanOrEqual(0.3);
      // no overlaps
      const dayBookings = bookings.filter((b) => b.start.startsWith(day));
      for (const b of dayBookings) {
        for (const other of dayBookings) {
          if (other.id === b.id) continue;
          expect(overlaps(b.start, b.end, other.start, other.end)).toBe(false);
        }
      }
    }
  });
});
