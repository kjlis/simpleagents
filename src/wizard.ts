import { getAgentByName } from "agents";
import { Hono } from "hono";
import { profileSchema } from "./profile-schema";
import { templateById } from "./templates";
import type { BusinessProfile } from "./types";

export const wizardApp = new Hono<{ Bindings: Env }>();

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 40) || "business"
  );
}

export async function provisionBusiness(
  env: Env,
  profile: BusinessProfile,
  template: string | null,
): Promise<string> {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 4);
  const slug = `${slugify(profile.name)}-${suffix}`;
  const stub = await getAgentByName(env.BusinessAgent, slug);
  const state = await stub.provision(profile);
  await env.DB.prepare(
    "INSERT INTO businesses (slug, name, template, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(slug, profile.name, template, state.expiresAt)
    .run();
  env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('business_created', ?, ?)")
    .bind(slug, JSON.stringify({ template }))
    .run()
    .catch(() => {});
  return slug;
}

async function verifyTurnstile(
  env: Env,
  token: string | undefined,
  ip: string | undefined,
): Promise<boolean> {
  // TURNSTILE_SECRET is an optional secret not present in wrangler.jsonc vars;
  // it may not be emitted by `wrangler types` — safe-cast to access it.
  const secret = (env as Record<string, unknown>).TURNSTILE_SECRET as string | undefined;
  if (!secret) return true; // not configured → skip (local dev / tests)
  if (!token) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret, response: token, remoteip: ip }),
  });
  const data = (await res.json()) as { success: boolean };
  return data.success;
}

wizardApp.post("/wizard/template", async (c) => {
  const { templateId } = await c.req.json().catch(() => ({}));
  const template = templateById(String(templateId ?? ""));
  if (!template) return c.json({ error: "Unknown template" }, 404);
  const slug = await provisionBusiness(c.env, template.profile, template.id);
  return c.json({ slug }, 201);
});

wizardApp.post("/wizard/provision", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!(await verifyTurnstile(c.env, body.turnstileToken, c.req.header("CF-Connecting-IP")))) {
    return c.json({ error: "Verification failed. Please retry." }, 403);
  }
  const parsed = profileSchema.safeParse(body.profile);
  if (!parsed.success) return c.json({ error: "Invalid profile", details: parsed.error.flatten() }, 422);
  const slug = await provisionBusiness(c.env, parsed.data, null);
  return c.json({ slug }, 201);
});
