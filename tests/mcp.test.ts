import { env, SELF } from "cloudflare:test";
import { getAgentByName } from "agents";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { TEMPLATES } from "../src/templates";

const SLUG = "mcp-test-biz";

beforeAll(async () => {
  const stub = await getAgentByName(env.BusinessAgent, SLUG);
  await stub.provision(TEMPLATES[1].profile);
});

// Streamable HTTP responses may be application/json or text/event-stream; handle both.
async function parseMcpBody(res: Response): Promise<any> {
  const ct = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (ct.includes("text/event-stream")) {
    const dataLine = text.split("\n").find((l) => l.startsWith("data:"));
    return JSON.parse(dataLine!.slice(5));
  }
  return JSON.parse(text);
}

async function mcpRequest(body: object, sessionId?: string): Promise<Response> {
  return SELF.fetch(`https://example.com/mcp/${SLUG}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("MCP endpoint", () => {
  it("initialize → tools/list → tools/call round trip", async () => {
    const initRes = await mcpRequest({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    expect(initRes.status).toBe(200);
    const sessionId = initRes.headers.get("mcp-session-id");
    expect(sessionId).toBeTruthy();
    const init = await parseMcpBody(initRes);
    expect(init.result.serverInfo.name).toBeTruthy();

    await mcpRequest({ jsonrpc: "2.0", method: "notifications/initialized" }, sessionId!);

    const listRes = await mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, sessionId!);
    const list = await parseMcpBody(listRes);
    const names = list.result.tools.map((t: any) => t.name).sort();
    expect(names).toEqual(["book_appointment", "check_availability", "get_business_info", "list_services"]);

    const callRes = await mcpRequest({
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "get_business_info", arguments: {} },
    }, sessionId!);
    const call = await parseMcpBody(callRes);
    const payload = JSON.parse(call.result.content[0].text);
    expect(payload.profile.name).toBe("Iron & Oak Barbers");

    // Metrics: exactly ONE agent_query row for the whole round trip — the
    // tools/call logs it; initialize/notifications/tools/list must not.
    // The insert is a floating promise inside the DO, so poll briefly.
    await vi.waitFor(async () => {
      const { results } = await env.DB
        .prepare("SELECT meta FROM events WHERE name = 'agent_query' AND slug = ?")
        .bind(SLUG).all<{ meta: string }>();
      expect(results).toHaveLength(1);
      expect(JSON.parse(results[0].meta)).toEqual({ via: "mcp", tool: "get_business_info" });
    });
  });

  it("tool call for expired business returns isError with friendly message", async () => {
    // use a session against a never-provisioned slug
    const res = await SELF.fetch("https://example.com/mcp/ghost-biz", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } },
      }),
    });
    const sessionId = res.headers.get("mcp-session-id")!;
    const callRes = await SELF.fetch("https://example.com/mcp/ghost-biz", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "Mcp-Session-Id": sessionId },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_services", arguments: {} } }),
    });
    const call = await parseMcpBody(callRes);
    expect(call.result.isError).toBe(true);
    expect(call.result.content[0].text).toContain("expired");
  });
});
