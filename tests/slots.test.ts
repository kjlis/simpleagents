import { describe, expect, it } from "vitest";
import { addDays, addMinutes, freeSlots, freeSlotsForDay, overlaps, weekdayOf } from "../src/slots";
import type { Booking, BusinessProfile } from "../src/types";

const profile: BusinessProfile = {
  name: "Test Cuts",
  description: "test barber",
  services: [
    { id: "haircut", name: "Haircut", durationMinutes: 30, price: "$25" },
    { id: "shave", name: "Shave", durationMinutes: 60, price: "$40" },
  ],
  hours: {
    mon: { open: "09:00", close: "12:00" },
    tue: { open: "09:00", close: "17:00" },
    wed: null, thu: null, fri: null, sat: null, sun: null,
  },
};

const NOW = "2026-07-01T00:00"; // a Wednesday

describe("date helpers", () => {
  it("weekdayOf", () => {
    expect(weekdayOf("2026-07-06")).toBe("mon");
    expect(weekdayOf("2026-07-05")).toBe("sun");
  });
  it("addDays crosses month boundaries", () => {
    expect(addDays("2026-07-31", 1)).toBe("2026-08-01");
  });
  it("addMinutes", () => {
    expect(addMinutes("2026-07-06T09:00", 30)).toBe("2026-07-06T09:30");
    expect(addMinutes("2026-07-06T23:45", 30)).toBe("2026-07-07T00:15");
  });
  it("overlaps", () => {
    expect(overlaps("2026-07-06T09:00", "2026-07-06T10:00", "2026-07-06T09:30", "2026-07-06T10:30")).toBe(true);
    expect(overlaps("2026-07-06T09:00", "2026-07-06T10:00", "2026-07-06T10:00", "2026-07-06T11:00")).toBe(false);
  });
});

describe("freeSlotsForDay", () => {
  it("generates duration-aligned slots within hours", () => {
    const slots = freeSlotsForDay(profile, [], "haircut", "2026-07-06", NOW); // mon 09-12
    expect(slots).toHaveLength(6); // 09:00..11:30 at 30min
    expect(slots[0]).toEqual({ start: "2026-07-06T09:00", end: "2026-07-06T09:30" });
    expect(slots[5]).toEqual({ start: "2026-07-06T11:30", end: "2026-07-06T12:00" });
  });
  it("longer service yields fewer slots", () => {
    expect(freeSlotsForDay(profile, [], "shave", "2026-07-06", NOW)).toHaveLength(3);
  });
  it("closed day yields none", () => {
    expect(freeSlotsForDay(profile, [], "haircut", "2026-07-08", NOW)).toHaveLength(0);
  });
  it("any booking blocks all services (single resource)", () => {
    const bookings: Booking[] = [{
      id: "b1", serviceId: "shave", serviceName: "Shave",
      start: "2026-07-06T09:30", end: "2026-07-06T10:30", customerName: "X", seeded: true,
    }];
    const slots = freeSlotsForDay(profile, bookings, "haircut", "2026-07-06", NOW);
    expect(slots.map((s) => s.start)).toEqual([
      "2026-07-06T09:00", "2026-07-06T10:30", "2026-07-06T11:00", "2026-07-06T11:30",
    ]);
  });
  it("filters slots in the past relative to nowIso", () => {
    const slots = freeSlotsForDay(profile, [], "haircut", "2026-07-06", "2026-07-06T10:15");
    expect(slots[0].start).toBe("2026-07-06T10:30");
  });
  it("unknown service throws", () => {
    expect(() => freeSlotsForDay(profile, [], "nope", "2026-07-06", NOW)).toThrow("UNKNOWN_SERVICE");
  });
});

describe("freeSlots (multi-day)", () => {
  it("spans days and skips closed ones", () => {
    const slots = freeSlots(profile, [], "haircut", "2026-07-06", 3, NOW); // mon+tue open, wed closed
    const days = new Set(slots.map((s) => s.start.slice(0, 10)));
    expect(days).toEqual(new Set(["2026-07-06", "2026-07-07"]));
    expect(slots.length).toBe(6 + 16);
  });
});
