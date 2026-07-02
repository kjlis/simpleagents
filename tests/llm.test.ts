// tests/llm.test.ts
// Adaptation note: @cloudflare/vitest-pool-workers@0.17.0 does not export fetchMock from
// "cloudflare:test". Using vi.stubGlobal to replace globalThis.fetch (which the pool worker
// wraps at startup) achieves the same no-network guarantee without hitting the real network.
import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatCompletion, modelFor } from "../src/llm";

beforeEach(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("unmocked fetch in llm.test.ts — stub fetch in your test");
  });
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("llm client", () => {
  it("modelFor prefers env vars and falls back to defaults", () => {
    expect(modelFor({ ...env, MODEL_AGENT: "test/model-x" } as Env, "agent")).toBe("test/model-x");
    expect(modelFor({ ...env, MODEL_EXTRACTION: "" } as Env, "extraction")).toBeTruthy();
  });

  it("posts to OpenRouter and returns choices[0].message", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: "hello" } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const testEnv = { ...env, OPENROUTER_API_KEY: "sk-test" } as Env;
    const msg = await chatCompletion(testEnv, "agent",
      { messages: [{ role: "user", content: "hi" }] });
    expect(msg.content).toBe("hello");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer sk-test");
    const reqBody = JSON.parse(init.body as string);
    expect(reqBody.model).toBe(modelFor(testEnv, "agent"));
    expect(reqBody.messages).toEqual([{ role: "user", content: "hi" }]);
  });

  it("throws on non-200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response("rate limited", { status: 429 }),
    ));
    await expect(chatCompletion({ ...env, OPENROUTER_API_KEY: "sk-test" } as Env, "agent",
      { messages: [{ role: "user", content: "hi" }] })).rejects.toThrow("OPENROUTER_429");
  });
});
