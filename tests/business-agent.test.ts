// tests/business-agent.test.ts
import { env, runInDurableObject, SELF } from "cloudflare:test";
import { getAgentByName } from "agents";
import { beforeEach, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/templates";

let counter = 0;
const freshSlug = () => `test-biz-${counter++}`;
const profile = TEMPLATES[0].profile; // tennis club, open 7 days

describe("BusinessAgent", () => {
  let slug: string;
  beforeEach(() => { slug = freshSlug(); });

  it("provision seeds bookings and sets expiry 7 days out", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    const state = await stub.provision(profile);
    expect(state.profile.name).toBe(profile.name);
    expect(state.bookings.length).toBeGreaterThan(10);
    expect(state.bookings.every((b) => b.seeded)).toBe(true);
    expect(state.expiresAt > state.createdAt).toBe(true);
  });

  it("getInfo increments queryCount; unprovisioned business throws BUSINESS_NOT_FOUND", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);
    await stub.getInfo("external");
    const info = await stub.getInfo("external");
    expect(info.queryCount).toBe(2);

    const missing = await getAgentByName(env.BusinessAgent, freshSlug());
    await expect(missing.getInfo("external")).rejects.toThrow("BUSINESS_NOT_FOUND");
  });

  it("checkAvailability returns only free slots", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    const state = await stub.provision(profile);
    const { slots } = await stub.checkAvailability("court-1h", state.createdAt.slice(0, 10), 3, "external");
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      expect(state.bookings.some((b) => s.start < b.end && b.start < s.end)).toBe(false);
    }
  });

  it("book succeeds on a free slot, then rejects the same slot with SLOT_UNAVAILABLE", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    const state = await stub.provision(profile);
    const { slots } = await stub.checkAvailability("court-1h", state.createdAt.slice(0, 10), 5, "embedded");
    const target = slots[0];
    const booking = await stub.book("court-1h", target.start, "Demo Visitor", "embedded");
    expect(booking.serviceId).toBe("court-1h");
    expect(booking.seeded).toBe(false);
    await expect(stub.book("court-1h", target.start, "Someone Else", "embedded"))
      .rejects.toThrow("SLOT_UNAVAILABLE");
  });

  it("book rejects unknown service", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);
    await expect(stub.book("nope", "2026-07-06T09:00", "X", "embedded")).rejects.toThrow("UNKNOWN_SERVICE");
  });

  it("expire clears state", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);
    await stub.expire();
    await expect(stub.getInfo("external")).rejects.toThrow("BUSINESS_NOT_FOUND");
  });

  it("browser WebSocket connections are readonly: client setState is rejected", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);

    const res = await SELF.fetch(`https://example.com/agents/business-agent/${slug}`, {
      headers: { Upgrade: "websocket" },
    });
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    ws.accept();

    const stateError = new Promise<{ type: string; error: string }>((resolve) => {
      ws.addEventListener("message", (e) => {
        const msg = JSON.parse(e.data as string);
        if (msg.type === "cf_agent_state_error") resolve(msg);
      });
    });
    // A malicious client tries to wipe the business state over the socket.
    ws.send(JSON.stringify({ type: "cf_agent_state", state: null }));
    const err = await stateError;
    expect(err.error).toBe("Connection is readonly");

    // State survived: the business still answers.
    const info = await stub.getInfo("external");
    expect(info.profile.name).toBe(profile.name);
    ws.close();
  });

  it("re-provisioning the same slug leaves exactly one pending expire schedule", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);
    await stub.provision(profile);
    // Use runInDurableObject to read listSchedules() directly from the live DO
    // instance — this is the most direct assertion the harness allows, since
    // listSchedules() is not guaranteed to be exposed as a plain RPC method
    // through the typed stub.
    const schedules = await runInDurableObject(stub, (instance) =>
      (instance as import("../src/business-agent").BusinessAgent).listSchedules(),
    );
    expect(schedules).toHaveLength(1);
    expect(schedules[0].callback).toBe("expire");
  });
});
