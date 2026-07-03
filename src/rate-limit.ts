import type { MiddlewareHandler } from "hono";

/**
 * Per-IP rate limiting via the Workers Rate Limiting binding (`ratelimits`
 * in wrangler.jsonc). Applied to the expensive endpoints (LLM calls, PDF
 * extraction, provisioning). When the binding is absent — local dev and the
 * vitest pool — limiting is skipped so tests and `wrangler dev` keep working.
 */
export function rateLimit(): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    // RATE_LIMITER may be missing from generated Env types until
    // `wrangler types` is re-run; safe-cast like TURNSTILE_SECRET.
    const limiter = (c.env as unknown as { RATE_LIMITER?: RateLimit }).RATE_LIMITER;
    if (!limiter) return next();
    const key = c.req.header("CF-Connecting-IP") ?? "unknown";
    const { success } = await limiter.limit({ key });
    if (!success) {
      return c.json({ error: "Too many requests — try again in a minute." }, 429);
    }
    return next();
  };
}
