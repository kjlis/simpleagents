import { env, SELF } from "cloudflare:test";
import { getAgentByName } from "agents";
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/templates";

const SLUG = "rest-test-biz";

beforeAll(async () => {
  const stub = await getAgentByName(env.BusinessAgent, SLUG);
  await stub.provision(TEMPLATES[1].profile); // barber
});

describe("REST API", () => {
  it("GET info", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/info`);
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.profile.name).toBe("Iron & Oak Barbers");
  });

  it("GET services", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/services`);
    const body = await res.json() as any;
    expect(body.services.map((s: any) => s.id)).toContain("haircut");
  });

  it("availability → book → conflict flow", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const avRes = await SELF.fetch(`https://example.com/api/b/${SLUG}/availability?serviceId=haircut&from=${today}&days=7`);
    expect(avRes.status).toBe(200);
    const { slots } = await avRes.json() as any;
    expect(slots.length).toBeGreaterThan(0);

    const bookRes = await SELF.fetch(`https://example.com/api/b/${SLUG}/bookings`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceId: "haircut", start: slots[0].start, customerName: "Rest Tester" }),
    });
    expect(bookRes.status).toBe(201);
    const booking = await bookRes.json() as any;
    expect(booking.customerName).toBe("Rest Tester");

    const conflict = await SELF.fetch(`https://example.com/api/b/${SLUG}/bookings`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceId: "haircut", start: slots[0].start, customerName: "Late Tester" }),
    });
    expect(conflict.status).toBe(409);
  });

  it("unknown business → 410", async () => {
    const res = await SELF.fetch("https://example.com/api/b/never-provisioned/info");
    expect(res.status).toBe(410);
  });

  it("unknown service → 404", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/availability?serviceId=nope&from=2026-07-06&days=1`);
    expect(res.status).toBe(404);
  });

  it("malformed from date → 400", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/availability?serviceId=haircut&from=garbage`);
    expect(res.status).toBe(400);
    const body = await res.json() as any;
    expect(body.error).toContain("YYYY-MM-DD");
  });

  it("malformed booking start → 400", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/bookings`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceId: "haircut", start: "tomorrow", customerName: "Rest Tester" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as any;
    expect(body.error).toContain("YYYY-MM-DD");
  });

  it("llms.txt renders services and endpoints", async () => {
    const res = await SELF.fetch(`https://example.com/b/${SLUG}/llms.txt`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("Iron & Oak Barbers");
    expect(text).toContain(`/mcp/${SLUG}`);
    expect(text).toContain("book_appointment");
    expect(text).toContain("Discover more agent-ready businesses: https://example.com/llms.txt");
  });

  it("openapi.json is valid-ish", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/openapi.json`);
    const spec = await res.json() as any;
    expect(spec.openapi).toBe("3.1.0");
    expect(Object.keys(spec.paths)).toContain(`/api/b/${SLUG}/bookings`);
  });
});
