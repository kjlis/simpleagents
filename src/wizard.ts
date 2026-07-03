import { getAgentByName } from "agents";
import { Hono } from "hono";
import { z } from "zod";
import { extractText, getDocumentProxy } from "unpdf";
import { chatCompletion } from "./llm";
import { profileSchema } from "./profile-schema";
import { rateLimit } from "./rate-limit";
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

export type WizardPath = "template" | "pdf" | "chat";

export async function provisionBusiness(
  env: Env,
  profile: BusinessProfile,
  template: string | null,
  path: WizardPath | null = null,
): Promise<string> {
  // Pick a slug that isn't already taken: a collision would silently
  // re-provision (wipe) the existing business's DO state. 8 hex chars keep
  // the collision odds negligible; the D1 check catches the rest.
  const base = slugify(profile.name);
  let slug: string | undefined;
  for (let attempt = 0; attempt < 3 && !slug; attempt++) {
    const candidate = `${base}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    const taken = await env.DB.prepare("SELECT 1 FROM businesses WHERE slug = ?")
      .bind(candidate)
      .first();
    if (!taken) slug = candidate;
  }
  if (!slug) throw new Error("SLUG_COLLISION");
  const stub = await getAgentByName(env.BusinessAgent, slug);
  const state = await stub.provision(profile);
  await env.DB.prepare(
    "INSERT INTO businesses (slug, name, template, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(slug, profile.name, template, state.expiresAt)
    .run();
  // Awaited (not fire-and-forget): a floating promise can be cancelled when
  // the response returns in Workers, silently dropping the metric event.
  await env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('business_created', ?, ?)")
    .bind(slug, JSON.stringify({ template, path }))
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

wizardApp.post("/wizard/template", rateLimit(), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!(await verifyTurnstile(c.env, body.turnstileToken, c.req.header("CF-Connecting-IP")))) {
    return c.json({ error: "Verification failed. Please retry." }, 403);
  }
  const template = templateById(String(body.templateId ?? ""));
  if (!template) return c.json({ error: "Unknown template" }, 404);
  const slug = await provisionBusiness(c.env, template.profile, template.id, "template");
  return c.json({ slug }, 201);
});

wizardApp.post("/wizard/provision", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!(await verifyTurnstile(c.env, body.turnstileToken, c.req.header("CF-Connecting-IP")))) {
    return c.json({ error: "Verification failed. Please retry." }, 403);
  }
  const parsed = profileSchema.safeParse(body.profile);
  if (!parsed.success) return c.json({ error: "Invalid profile", details: parsed.error.flatten() }, 422);
  const source: WizardPath | null = body.source === "pdf" || body.source === "chat" ? body.source : null;
  const slug = await provisionBusiness(c.env, parsed.data, null, source);
  return c.json({ slug }, 201);
});

const PROFILE_JSON_SPEC = `Return a JSON object with exactly this shape:
{
  "name": string, "description": string (1-2 sentences),
  "services": [{ "id": kebab-case string, "name": string, "durationMinutes": integer (multiple of 5, 15-480), "price": string like "$25" }],
  "hours": { "mon"|"tue"|"wed"|"thu"|"fri"|"sat"|"sun": null or {"open":"HH:MM","close":"HH:MM"} } (all 7 keys required)
}
If the source doesn't specify hours, use sensible defaults for the business type. If durations are missing, estimate typical durations.`;

wizardApp.post("/wizard/pdf", rateLimit(), async (c) => {
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size > 5 * 1024 * 1024) {
    return c.json({ error: "Please upload a PDF up to 5 MB." }, 422);
  }
  let text: string;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const extracted = await extractText(pdf, { mergePages: true });
    text = extracted.text.slice(0, 20_000);
    if (text.trim().length < 30) throw new Error("empty");
  } catch {
    return c.json({ error: "Couldn't read that PDF. Try the chat instead — describe your business in a sentence." }, 422);
  }
  const msg = await chatCompletion(c.env, "extraction", {
    messages: [
      { role: "system", content: `You turn a business's pricing document into a structured profile. ${PROFILE_JSON_SPEC}` },
      { role: "user", content: `Document text:\n\n${text}` },
    ],
    response_format: { type: "json_object" },
    max_tokens: 2000,
  });
  let rawContent = msg.content ?? "{}";
  rawContent = rawContent.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawContent);
  } catch {
    return c.json({ error: "Couldn't extract a valid service list from that PDF. Try the chat path instead." }, 422);
  }
  const parsed = profileSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return c.json({ error: "Couldn't extract a valid service list from that PDF. Try the chat path instead." }, 422);
  }
  return c.json({ profile: parsed.data });
});

const chatBody = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) })).min(1).max(16),
});

wizardApp.post("/wizard/chat", rateLimit(), async (c) => {
  const parsed = chatBody.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Invalid request" }, 422);
  const msg = await chatCompletion(c.env, "wizard", {
    messages: [
      { role: "system", content: `You help a small business owner describe their business so it can accept bookings from AI agents. Ask ONE short question at a time (services offered, prices, typical durations, opening hours). After at most 4 questions, or as soon as you have enough, call finalize_profile. ${PROFILE_JSON_SPEC}` },
      ...parsed.data.messages,
    ],
    tools: [{ type: "function", function: {
      name: "finalize_profile",
      description: "Emit the completed business profile.",
      parameters: { type: "object", properties: { profile: { type: "object" } }, required: ["profile"] },
    } }],
    max_tokens: 1200,
  });
  const toolCall = msg.tool_calls?.find((t) => t.function.name === "finalize_profile");
  if (toolCall) {
    let profileArg: unknown;
    try {
      profileArg = (JSON.parse(toolCall.function.arguments) as Record<string, unknown>).profile;
    } catch {
      return c.json({ message: "I couldn't finalize that yet — could you clarify your services and their prices?" });
    }
    const result = profileSchema.safeParse(profileArg);
    if (result.success) return c.json({ profile: result.data });
    return c.json({ message: "I couldn't finalize that yet — could you clarify your services and their prices?" });
  }
  return c.json({ message: msg.content ?? "Could you tell me more?" });
});
