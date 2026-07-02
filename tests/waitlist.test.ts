import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("waitlist + stats", () => {
  it("accepts an email, idempotently", async () => {
    for (let i = 0; i < 2; i++) {
      const res = await SELF.fetch("https://example.com/api/waitlist", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "owner@example.com", source: "landing" }),
      });
      expect(res.status).toBe(201);
    }
  });
  it("rejects invalid email", async () => {
    const res = await SELF.fetch("https://example.com/api/waitlist", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email" }),
    });
    expect(res.status).toBe(422);
  });
  it("stats returns counters", async () => {
    const res = await SELF.fetch("https://example.com/api/stats");
    const body = await res.json() as any;
    expect(typeof body.agentQueries).toBe("number");
    expect(typeof body.businessesCreated).toBe("number");
  });
});
