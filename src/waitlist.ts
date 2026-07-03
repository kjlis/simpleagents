import { Hono } from "hono";
import { z } from "zod";

export const waitlistApp = new Hono<{ Bindings: Env }>();

waitlistApp.post("/waitlist", async (c) => {
  const parsed = z.object({ email: z.string().email().max(200), source: z.string().max(40).optional() })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Please enter a valid email." }, 422);
  const email = parsed.data.email.trim().toLowerCase();
  await c.env.DB.prepare("INSERT INTO waitlist (email, source) VALUES (?, ?) ON CONFLICT(email) DO NOTHING")
    .bind(email, parsed.data.source ?? null).run();
  return c.json({ ok: true }, 201);
});

waitlistApp.get("/stats", async (c) => {
  const queries = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE name = 'agent_query'").first<{ n: number }>();
  const businesses = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM businesses").first<{ n: number }>();
  return c.json({ agentQueries: queries?.n ?? 0, businessesCreated: businesses?.n ?? 0 });
});

waitlistApp.get("/config", (c) => {
  return c.json({ turnstileSiteKey: c.env.TURNSTILE_SITE_KEY || null });
});
