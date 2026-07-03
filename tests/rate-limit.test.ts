import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { rateLimit } from "../src/rate-limit";

function makeApp() {
  const app = new Hono<{ Bindings: Env }>();
  app.post("/x", rateLimit(), (c) => c.json({ ok: true }));
  return app;
}

describe("rate limit middleware", () => {
  it("skips limiting when the binding is absent (local dev / tests)", async () => {
    const app = makeApp();
    const res = await app.request("/x", { method: "POST" }, {} as Env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("returns 429 once the limiter denies, keyed on CF-Connecting-IP", async () => {
    const app = makeApp();
    let calls = 0;
    const seenKeys: string[] = [];
    const LIMIT = 3;
    const stub = {
      RATE_LIMITER: {
        limit: vi.fn(async ({ key }: { key: string }) => {
          seenKeys.push(key);
          calls++;
          return { success: calls <= LIMIT };
        }),
      },
    } as unknown as Env;

    for (let i = 0; i < LIMIT; i++) {
      const ok = await app.request("/x", { method: "POST", headers: { "CF-Connecting-IP": "1.2.3.4" } }, stub);
      expect(ok.status).toBe(200);
    }
    const denied = await app.request("/x", { method: "POST", headers: { "CF-Connecting-IP": "1.2.3.4" } }, stub);
    expect(denied.status).toBe(429);
    expect(await denied.json()).toEqual({ error: "Too many requests — try again in a minute." });
    expect(seenKeys.every((k) => k === "1.2.3.4")).toBe(true);
  });

  it("falls back to 'unknown' when CF-Connecting-IP is missing", async () => {
    const app = makeApp();
    const limit = vi.fn(async () => ({ success: true }));
    const stub = { RATE_LIMITER: { limit } } as unknown as Env;
    const res = await app.request("/x", { method: "POST" }, stub);
    expect(res.status).toBe(200);
    expect(limit).toHaveBeenCalledWith({ key: "unknown" });
  });
});
