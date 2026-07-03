import { env, SELF } from "cloudflare:test";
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
  it("config returns null turnstileSiteKey when unset (test env override)", async () => {
    const res = await SELF.fetch("https://example.com/api/config");
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.turnstileSiteKey).toBeNull();
  });
  it("config returns the site key when configured", async () => {
    const original = env.TURNSTILE_SITE_KEY;
    env.TURNSTILE_SITE_KEY = "1x00000000000000000000AA";
    try {
      const res = await SELF.fetch("https://example.com/api/config");
      const body = await res.json() as any;
      expect(body.turnstileSiteKey).toBe("1x00000000000000000000AA");
    } finally {
      env.TURNSTILE_SITE_KEY = original;
    }
  });
});
