import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { executeTool, mapDomainError } from "./tools";

type Props = { slug: string };

export class BusinessMcp extends McpAgent<Env, unknown, Props> {
  server = new McpServer({ name: "simple-agents-business", version: "1.0.0" });

  async init(): Promise<void> {
    const call = (name: string) => async (args: Record<string, unknown>) => {
      try {
        // Props are set by the router on every /mcp/:slug request; a missing
        // slug falls through to executeTool's BUSINESS_NOT_FOUND path.
        const slug = this.props?.slug ?? "";
        const text = await executeTool(this.env, slug, name, args, "external");
        // Metrics: one agent_query per successful tool call. ctx.waitUntil is
        // not available inside a Durable Object, so this is a deliberate
        // floating promise with a .catch — metrics are best-effort.
        this.env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('agent_query', ?, ?)")
          .bind(slug, JSON.stringify({ via: "mcp", tool: name })).run().catch(() => {});
        return { content: [{ type: "text" as const, text }] };
      } catch (e) {
        return { content: [{ type: "text" as const, text: mapDomainError(e).error }], isError: true };
      }
    };

    this.server.registerTool(
      "get_business_info",
      { description: "Get the business profile: name, description, services, opening hours." },
      call("get_business_info"),
    );
    this.server.registerTool(
      "list_services",
      { description: "List bookable services with id, duration in minutes, and price." },
      call("list_services"),
    );
    this.server.registerTool(
      "check_availability",
      {
        description:
          "List free slots for a service. All times are business-local, format YYYY-MM-DDTHH:MM.",
        inputSchema: {
          serviceId: z.string().describe("id from list_services"),
          from: z.string().describe("start date YYYY-MM-DD"),
          days: z.number().int().min(1).max(7).optional().describe("days to scan, default 3"),
        },
      },
      call("check_availability"),
    );
    this.server.registerTool(
      "book_appointment",
      {
        description: "Book a free slot. start must exactly match a slot returned by check_availability.",
        inputSchema: {
          serviceId: z.string(),
          start: z.string().describe("slot start, e.g. 2026-07-03T09:00"),
          customerName: z.string(),
        },
      },
      call("book_appointment"),
    );
  }
}
