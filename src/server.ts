import { routeAgentRequest } from "agents";
import { Hono } from "hono";
import { BusinessMcp } from "./business-mcp";
import { embeddedApp } from "./embedded-agent";
import { llmsTxt, restApp } from "./rest";
import { mapDomainError } from "./tools";
import { waitlistApp } from "./waitlist";
import { wizardApp } from "./wizard";

const app = new Hono<{ Bindings: Env }>();
app.get("/health", (c) => c.json({ ok: true }));
app.route("/api", restApp);
app.route("/api", wizardApp);
app.route("/api", embeddedApp);
app.route("/api", waitlistApp);
app.get("/b/:slug/llms.txt", async (c) => {
  try {
    return c.text(await llmsTxt(c.env, c.req.param("slug"), new URL(c.req.url).origin));
  } catch (e) {
    const { status, error } = mapDomainError(e);
    return c.json({ error }, status as 410);
  }
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    const mcpMatch = url.pathname.match(/^\/mcp\/([a-z0-9-]+)$/);
    if (mcpMatch) {
      const slug = mcpMatch[1];
      // Props are delivered to the McpAgent instance via ctx.props.
      (ctx as ExecutionContext & { props: { slug: string } }).props = { slug };
      ctx.waitUntil(
        env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('agent_query', ?, ?)")
          .bind(slug, JSON.stringify({ via: "mcp" })).run().then(() => undefined).catch(() => {}),
      );
      const rewritten = new Request(new URL("/mcp", url.origin), request);
      return BusinessMcp.serve("/mcp", { binding: "BusinessMcp" }).fetch(rewritten, env, ctx);
    }

    const agentResponse = await routeAgentRequest(request, env);
    if (agentResponse) return agentResponse;

    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;

export { BusinessAgent } from "./business-agent";
export { BusinessMcp };
