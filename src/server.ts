import { routeAgentRequest } from "agents";
import { Hono } from "hono";
import { BusinessMcp } from "./business-mcp";
import { discoveryApp, platformLlmsTxt } from "./discovery";
import { embeddedApp } from "./embedded-agent";
import { PlatformMcp } from "./platform-mcp";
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
app.route("/api", discoveryApp);
app.get("/llms.txt", (c) => c.text(platformLlmsTxt(new URL(c.req.url).origin)));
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

    // Platform-wide MCP server (discovery: search_businesses, get_business,
    // list_professions) at the bare /mcp path — checked before the
    // per-business /mcp/:slug regex below, since that regex requires a slug
    // segment and would not otherwise collide.
    if (url.pathname === "/mcp") {
      return PlatformMcp.serve("/mcp", { binding: "PlatformMcp" }).fetch(request, env, ctx);
    }

    const mcpMatch = url.pathname.match(/^\/mcp\/([a-z0-9-]+)$/);
    if (mcpMatch) {
      const slug = mcpMatch[1];
      // Props are delivered to the McpAgent instance via ctx.props.
      // agent_query events are logged at the tool-call site inside
      // BusinessMcp (per tool call, not per HTTP message — initialize and
      // tools/list should not count as queries).
      (ctx as ExecutionContext & { props: { slug: string } }).props = { slug };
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
export { PlatformMcp };
