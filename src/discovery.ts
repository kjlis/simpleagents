import { Hono } from "hono";

export interface BusinessCard {
  slug: string;
  name: string;
  profession: string | null;
  createdAt: string;
  endpoints: { mcp: string; rest: string; llmsTxt: string; page: string };
}

export interface SearchOptions {
  q?: string;
  profession?: string;
  limit?: number;
}

function clampLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return 20;
  return Math.min(50, Math.max(1, Math.trunc(limit as number)));
}

function endpointsFor(slug: string, origin: string): BusinessCard["endpoints"] {
  return {
    mcp: `${origin}/mcp/${slug}`,
    rest: `${origin}/api/b/${slug}`,
    llmsTxt: `${origin}/b/${slug}/llms.txt`,
    page: `${origin}/b/${slug}`,
  };
}

export async function searchBusinesses(env: Env, opts: SearchOptions, origin: string): Promise<BusinessCard[]> {
  const now = new Date().toISOString().slice(0, 16);
  const clauses = ["expires_at > ?"];
  const params: unknown[] = [now];
  if (opts.profession) {
    clauses.push("template = ?");
    params.push(opts.profession);
  }
  if (opts.q) {
    clauses.push("(name LIKE ? COLLATE NOCASE OR template LIKE ? COLLATE NOCASE)");
    params.push(`%${opts.q}%`, `%${opts.q}%`);
  }
  const limit = clampLimit(opts.limit);
  const sql = `SELECT slug, name, template, created_at, expires_at FROM businesses WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`;
  params.push(limit);
  const { results } = await env.DB.prepare(sql)
    .bind(...params)
    .all<{ slug: string; name: string; template: string | null; created_at: string; expires_at: string }>();
  return results.map((r) => ({
    slug: r.slug,
    name: r.name,
    profession: r.template,
    createdAt: r.created_at,
    endpoints: endpointsFor(r.slug, origin),
  }));
}

export const discoveryApp = new Hono<{ Bindings: Env }>();

discoveryApp.get("/businesses", async (c) => {
  const origin = new URL(c.req.url).origin;
  const q = c.req.query("q") || undefined;
  const profession = c.req.query("profession") || undefined;
  const limitParam = c.req.query("limit");
  const businesses = await searchBusinesses(
    c.env,
    { q, profession, limit: limitParam ? Number(limitParam) : undefined },
    origin,
  );
  // Fire-and-forget metrics, same pattern as restApp's logQuery: no per-business
  // slug for a platform-wide search, so slug is null.
  c.executionCtx.waitUntil(
    c.env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('agent_query', NULL, ?)")
      .bind(JSON.stringify({ via: "rest", tool: "search_businesses" }))
      .run()
      .catch(() => {}),
  );
  return c.json({ businesses });
});

export function platformLlmsTxt(origin: string): string {
  return `# Simple Agents

> Agent-ready bookings for local businesses. Every business on this platform
> exposes its own MCP server and REST API so an AI agent can check
> availability and book appointments directly, no human in the loop.

## Discover businesses (for agents)
- Search: GET ${origin}/api/businesses?q=<name or profession>
  Also accepts ?profession=<template id> and ?limit=<1-50, default 20>.
- Platform MCP server (Streamable HTTP): ${origin}/mcp
  Tools: search_businesses, get_business, list_professions

## Per-business endpoints
Each business returned by the tools above exposes:
- MCP server: ${origin}/mcp/<slug>
- REST API: ${origin}/api/b/<slug> (OpenAPI at .../openapi.json)
- Human-readable summary: ${origin}/b/<slug>/llms.txt

## Conventions
All times are business-local, naive ISO strings, format YYYY-MM-DDTHH:MM
(no timezone offset — each business's own local time). Demo businesses
expire 7 days after creation; expired slugs disappear from search and
return an error from their MCP/REST endpoints.

## Business owners
Want your own business listed here? Create one in a minute at ${origin}.
`;
}
