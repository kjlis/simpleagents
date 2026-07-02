import { Hono } from "hono";
import { llmsTxt, restApp } from "./rest";
import { mapDomainError } from "./tools";

const app = new Hono<{ Bindings: Env }>();
app.get("/health", (c) => c.json({ ok: true }));
app.route("/api", restApp);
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
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;

export { BusinessAgent } from "./business-agent";
