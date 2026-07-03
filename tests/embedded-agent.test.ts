// tests/embedded-agent.test.ts
// Adaptation note: the pool does not export fetchMock from "cloudflare:test".
// We use vi.stubGlobal("fetch", vi.fn()) with sequential mockImplementationOnce
// calls instead, matching the pattern in tests/llm.test.ts and tests/wizard.test.ts.
import { env, SELF } from "cloudflare:test";
import { getAgentByName } from "agents";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TEMPLATES } from "../src/templates";

const SLUG = "embedded-test-biz";

beforeAll(async () => {
  const stub = await getAgentByName(env.BusinessAgent, SLUG);
  await stub.provision(TEMPLATES[1].profile); // barber
});

async function readSse(res: Response): Promise<any[]> {
  const text = await res.text();
  return text.split("\n\n").filter((c) => c.startsWith("data:")).map((c) => JSON.parse(c.slice(5)));
}

describe("embedded agent", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => {
      throw new Error("unmocked fetch in embedded-agent.test.ts — stub fetch in your test");
    });
  });

  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("runs a tool loop: check availability → book → final message", async () => {
    const stub = await getAgentByName(env.BusinessAgent, SLUG);
    const today = new Date().toISOString().slice(0, 10);
    const { slots } = await stub.checkAvailability("haircut", today, 7, "embedded");
    const target = slots[slots.length - 1];

    const fetchMock = vi.fn()
      .mockImplementationOnce(() => Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
          { id: "c1", type: "function", function: { name: "check_availability", arguments: JSON.stringify({ serviceId: "haircut", from: today, days: 7 }) } },
        ] } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )))
      .mockImplementationOnce(() => Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
          { id: "c2", type: "function", function: { name: "book_appointment", arguments: JSON.stringify({ serviceId: "haircut", start: target.start, customerName: "Demo Visitor" }) } },
        ] } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )))
      .mockImplementationOnce(() => Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: `Booked your haircut for ${target.start}!` } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )));

    vi.stubGlobal("fetch", fetchMock);

    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/chat`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "book me a haircut" }] }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = await readSse(res);
    const types = events.map((e: any) => e.type);
    expect(types).toContain("tool_call");
    expect(types).toContain("tool_result");
    expect(types[types.length - 1]).toBe("done");
    const finalText = events.filter((e: any) => e.type === "assistant").map((e: any) => e.content).join(" ");
    expect(finalText).toContain("Booked");

    const info = await stub.getInfo("embedded");
    // the booking landed in state
    const afterSlots = (await stub.checkAvailability("haircut", today, 7, "embedded")).slots;
    expect(afterSlots.some((s: any) => s.start === target.start)).toBe(false);
    expect(info.queryCount).toBeGreaterThan(0);

    // Metrics: each successful tool execution logged an agent_query row
    // (via waitUntil), and the successful booking logged embedded_booking.
    await vi.waitFor(async () => {
      const { results } = await env.DB
        .prepare("SELECT meta FROM events WHERE name = 'agent_query' AND slug = ?")
        .bind(SLUG).all<{ meta: string }>();
      const metas = results.map((r) => JSON.parse(r.meta));
      expect(metas).toContainEqual({ via: "embedded", tool: "check_availability" });
      expect(metas).toContainEqual({ via: "embedded", tool: "book_appointment" });

      const bookings = await env.DB
        .prepare("SELECT COUNT(*) AS n FROM events WHERE name = 'embedded_booking' AND slug = ?")
        .bind(SLUG).first<{ n: number }>();
      expect(bookings?.n).toBe(1);
    });
  });

  it("rejects over-long conversations", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/chat`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: Array.from({ length: 15 }, () => ({ role: "user", content: "x" })) }),
    });
    expect(res.status).toBe(422);
  });
});
