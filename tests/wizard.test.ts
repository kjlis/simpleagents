import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { profileSchema } from "../src/profile-schema";
import { TEMPLATES } from "../src/templates";

describe("profileSchema", () => {
  it("accepts every template profile", () => {
    for (const t of TEMPLATES) expect(profileSchema.safeParse(t.profile).success).toBe(true);
  });
  it("rejects bad hours and bad durations", () => {
    const bad = structuredClone(TEMPLATES[0].profile) as any;
    bad.hours.mon = { open: "18:00", close: "09:00" };
    expect(profileSchema.safeParse(bad).success).toBe(false);
    const bad2 = structuredClone(TEMPLATES[0].profile) as any;
    bad2.services[0].durationMinutes = 7;
    expect(profileSchema.safeParse(bad2).success).toBe(false);
  });
});

describe("wizard endpoints", () => {
  it("POST /api/wizard/template provisions a working business", async () => {
    const res = await SELF.fetch("https://example.com/api/wizard/template", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: "barber" }),
    });
    expect(res.status).toBe(201);
    const { slug } = await res.json() as any;
    expect(slug).toMatch(/^iron-oak-barbers-[a-z0-9]{4}$/);

    const info = await SELF.fetch(`https://example.com/api/b/${slug}/info`);
    expect(info.status).toBe(200);

    const row = await env.DB.prepare("SELECT * FROM businesses WHERE slug = ?").bind(slug).first();
    expect(row?.template).toBe("barber");
  });

  it("unknown template → 404", async () => {
    const res = await SELF.fetch("https://example.com/api/wizard/template", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: "spaceport" }),
    });
    expect(res.status).toBe(404);
  });

  it("POST /api/wizard/provision validates profile", async () => {
    const good = await SELF.fetch("https://example.com/api/wizard/provision", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: TEMPLATES[2].profile }),
    });
    expect(good.status).toBe(201);

    const bad = await SELF.fetch("https://example.com/api/wizard/provision", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: { name: "x" } }),
    });
    expect(bad.status).toBe(422);
  });
});
