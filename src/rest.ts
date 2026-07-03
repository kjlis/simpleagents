import { Hono } from "hono";
import { executeTool, mapDomainError } from "./tools";
import { getAgentByName } from "agents";

export const restApp = new Hono<{ Bindings: Env }>();

const run = async (c: any, tool: string, args: Record<string, unknown>, okStatus = 200) => {
  try {
    const result = await executeTool(c.env, c.req.param("slug"), tool, args, "external");
    logQuery(c, tool);
    return c.body(result, okStatus, { "Content-Type": "application/json" });
  } catch (e) {
    const { status, error } = mapDomainError(e);
    return c.json({ error }, status as 404);
  }
};

function logQuery(c: any, tool: string): void {
  const slug = c.req.param("slug");
  c.executionCtx.waitUntil(
    c.env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('agent_query', ?, ?)")
      .bind(slug, JSON.stringify({ via: "rest", tool })).run().catch(() => {}),
  );
}

restApp.get("/b/:slug/info", (c) => run(c, "get_business_info", {}));
restApp.get("/b/:slug/services", (c) => run(c, "list_services", {}));
restApp.get("/b/:slug/availability", (c) =>
  run(c, "check_availability", {
    serviceId: c.req.query("serviceId"), from: c.req.query("from"), days: Number(c.req.query("days") ?? 3),
  }));
restApp.post("/b/:slug/bookings", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  return run(c, "book_appointment", body, 201);
});

restApp.get("/b/:slug/openapi.json", (c) => {
  const slug = c.req.param("slug");
  const origin = new URL(c.req.url).origin;
  const base = `/api/b/${slug}`;
  return c.json({
    openapi: "3.1.0",
    info: { title: `Booking API — ${slug}`, version: "1.0.0", description: "All times are business-local naive ISO strings, e.g. 2026-07-03T09:00." },
    servers: [{ url: origin }],
    paths: {
      [`${base}/info`]: { get: { summary: "Business profile", responses: { "200": { description: "profile" } } } },
      [`${base}/services`]: { get: { summary: "List services", responses: { "200": { description: "services" } } } },
      [`${base}/availability`]: { get: { summary: "Free slots", parameters: [
        { name: "serviceId", in: "query", required: true, schema: { type: "string" } },
        { name: "from", in: "query", required: true, schema: { type: "string", format: "date" } },
        { name: "days", in: "query", schema: { type: "integer", minimum: 1, maximum: 7 } },
      ], responses: { "200": { description: "slots" } } } },
      [`${base}/bookings`]: { post: { summary: "Book a slot", requestBody: { required: true, content: { "application/json": {
        schema: { type: "object", required: ["serviceId", "start", "customerName"], properties: {
          serviceId: { type: "string" }, start: { type: "string", example: "2026-07-03T09:00" }, customerName: { type: "string" },
        } } } } }, responses: { "201": { description: "booking confirmed" }, "409": { description: "slot taken" } } } },
    },
  });
});

export async function llmsTxt(env: Env, slug: string, origin: string): Promise<string> {
  const stub = await getAgentByName(env.BusinessAgent, slug);
  const info = await stub.getInfo("external");
  const services = info.profile.services
    .map((s) => `- ${s.name} (id: ${s.id}) — ${s.durationMinutes} min — ${s.price}`).join("\n");
  const hours = Object.entries(info.profile.hours)
    .map(([d, h]) => `- ${d}: ${h ? `${h.open}-${h.close}` : "closed"}`).join("\n");
  return `# ${info.profile.name}

> ${info.profile.description}

This business accepts bookings from AI agents. All times are business-local, format YYYY-MM-DDTHH:MM.

## Services
${services}

## Opening hours
${hours}

## How to book (for agents)
- MCP server (Streamable HTTP): ${origin}/mcp/${slug}
  Tools: get_business_info, list_services, check_availability, book_appointment
- REST API: ${origin}/api/b/${slug} — OpenAPI spec at ${origin}/api/b/${slug}/openapi.json
  GET /availability?serviceId=&from=YYYY-MM-DD&days=3 then POST /bookings {serviceId, start, customerName}

Demo business — expires ${info.expiresAt}. Powered by Simple Agents (${origin}). Discover more agent-ready businesses: ${origin}/llms.txt
`;
}
