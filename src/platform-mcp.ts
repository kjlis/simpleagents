import { getAgentByName } from "agents";
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { searchBusinesses } from "./discovery";
import { TEMPLATES } from "./templates";
import { mapDomainError } from "./tools";

// PlatformMcp is a singleton Durable Object (there is exactly one instance,
// unlike BusinessMcp which is keyed per slug), so it never receives
// per-request props carrying the incoming request's origin the way
// BusinessMcp does via ctx.props. Rather than plumb the request URL through
// init() (McpAgent doesn't expose it there), endpoint URLs returned by these
// tools are built from PUBLIC_ORIGIN, a wrangler.jsonc var. REST responses
// and llms.txt keep using the request's own origin, since they run inside a
// normal Hono handler that has access to it — this file is the one place
// that needs the static fallback.
const DEFAULT_ORIGIN = "https://simple-agents.k-6dd.workers.dev";

function originOf(env: Env): string {
  return env.PUBLIC_ORIGIN || DEFAULT_ORIGIN;
}

export class PlatformMcp extends McpAgent<Env> {
  server = new McpServer({ name: "simple-agents-platform", version: "1.0.0" });

  async init(): Promise<void> {
    // Metrics: one agent_query event per successful tool call, same
    // best-effort floating-promise pattern as BusinessMcp (no waitUntil
    // available inside a Durable Object).
    const log = (tool: string): void => {
      this.env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('agent_query', NULL, ?)")
        .bind(JSON.stringify({ via: "mcp-platform", tool }))
        .run()
        .catch(() => {});
    };

    this.server.registerTool(
      "search_businesses",
      {
        description: "Search businesses on the Simple Agents platform by name or profession.",
        inputSchema: {
          query: z.string().optional().describe("free-text match against business name or profession"),
          profession: z.string().optional().describe("exact profession/template id, e.g. barber"),
          limit: z.number().int().min(1).max(50).optional().describe("max results, default 20"),
        },
      },
      async (args: { query?: string; profession?: string; limit?: number }) => {
        const businesses = await searchBusinesses(
          this.env,
          { q: args.query, profession: args.profession, limit: args.limit },
          originOf(this.env),
        );
        log("search_businesses");
        return { content: [{ type: "text" as const, text: JSON.stringify({ businesses }) }] };
      },
    );

    this.server.registerTool(
      "get_business",
      {
        description: "Get a business's profile and instructions for how to book with it.",
        inputSchema: { slug: z.string().describe("business slug, from search_businesses") },
      },
      async ({ slug }: { slug: string }) => {
        try {
          const stub = await getAgentByName(this.env.BusinessAgent, slug);
          const info = await stub.getInfo("external");
          const origin = originOf(this.env);
          const text = JSON.stringify({
            slug,
            profile: info.profile,
            expiresAt: info.expiresAt,
            endpoints: {
              mcp: `${origin}/mcp/${slug}`,
              rest: `${origin}/api/b/${slug}`,
              llmsTxt: `${origin}/b/${slug}/llms.txt`,
              page: `${origin}/b/${slug}`,
            },
            howToBook:
              "Connect to endpoints.mcp (or endpoints.rest) directly, then: list_services → " +
              "check_availability(serviceId, from) → book_appointment(serviceId, start, customerName). " +
              "All times are business-local, format YYYY-MM-DDTHH:MM.",
          });
          log("get_business");
          return { content: [{ type: "text" as const, text }] };
        } catch (e) {
          return { content: [{ type: "text" as const, text: mapDomainError(e).error }], isError: true };
        }
      },
    );

    this.server.registerTool(
      "list_professions",
      {
        description:
          "List business professions/templates available on the platform, with how many active demo businesses exist for each.",
      },
      async () => {
        const now = new Date().toISOString().slice(0, 16);
        const { results } = await this.env.DB.prepare(
          "SELECT template, COUNT(*) as count FROM businesses WHERE expires_at > ? GROUP BY template",
        )
          .bind(now)
          .all<{ template: string | null; count: number }>();
        const counts = new Map(results.map((r) => [r.template, r.count]));
        const professions = TEMPLATES.map((t) => ({
          id: t.id,
          label: t.label,
          activeCount: counts.get(t.id) ?? 0,
        }));
        log("list_professions");
        return { content: [{ type: "text" as const, text: JSON.stringify({ professions }) }] };
      },
    );
  }
}
