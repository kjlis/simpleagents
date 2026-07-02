// tests/llm.test.ts
// Adaptation note: @cloudflare/vitest-pool-workers@0.17.0 does not export fetchMock from
// "cloudflare:test". Using vi.stubGlobal to replace globalThis.fetch (which the pool worker
// wraps at startup) achieves the same no-network guarantee without hitting the real network.
import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatCompletion, modelFor } from "../src/llm";

afterEach(() => { vi.restoreAllMocks(); });

describe("llm client", () => {
  it("modelFor prefers env vars and falls back to defaults", () => {
    expect(modelFor({ ...env, MODEL_AGENT: "test/model-x" } as Env, "agent")).toBe("test/model-x");
    expect(modelFor({ ...env, MODEL_EXTRACTION: "" } as Env, "extraction")).toBeTruthy();
  });

  it("posts to OpenRouter and returns choices[0].message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: "hello" } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ));
    const msg = await chatCompletion({ ...env, OPENROUTER_API_KEY: "sk-test" } as Env, "agent",
      { messages: [{ role: "user", content: "hi" }] });
    expect(msg.content).toBe("hello");
  });

  it("throws on non-200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response("rate limited", { status: 429 }),
    ));
    await expect(chatCompletion({ ...env, OPENROUTER_API_KEY: "sk-test" } as Env, "agent",
      { messages: [{ role: "user", content: "hi" }] })).rejects.toThrow("OPENROUTER_429");
  });
});
