import { describe, expect, it } from "vitest";
import { TEMPLATES, templateById } from "../src/templates";

describe("templates", () => {
  it("has 12 templates with unique ids", () => {
    expect(TEMPLATES).toHaveLength(12);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(12);
  });
  it("every template has 3-6 services with valid durations and unique service ids", () => {
    for (const t of TEMPLATES) {
      expect(t.profile.services.length).toBeGreaterThanOrEqual(3);
      expect(t.profile.services.length).toBeLessThanOrEqual(6);
      expect(new Set(t.profile.services.map((s) => s.id)).size).toBe(t.profile.services.length);
      for (const s of t.profile.services) {
        expect(s.durationMinutes).toBeGreaterThanOrEqual(15);
        expect(s.durationMinutes % 15).toBe(0);
        expect(s.price).toMatch(/\d/);
      }
      const openDays = Object.values(t.profile.hours).filter(Boolean);
      expect(openDays.length).toBeGreaterThanOrEqual(5);
      for (const h of openDays) expect(h!.open < h!.close).toBe(true);
    }
  });
  it("templateById works", () => {
    expect(templateById("tennis-club")?.label).toContain("Tennis");
    expect(templateById("nope")).toBeUndefined();
  });
});
