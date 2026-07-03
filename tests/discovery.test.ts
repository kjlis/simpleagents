import { env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/templates";
import { provisionBusiness } from "../src/wizard";

let barberSlug: string;
let tennisSlug: string;

beforeAll(async () => {
  const barberTemplate = TEMPLATES.find((t) => t.id === "barber")!;
  const tennisTemplate = TEMPLATES.find((t) => t.id === "tennis-club")!;
  barberSlug = await provisionBusiness(env, barberTemplate.profile, barberTemplate.id, "template");
  tennisSlug = await provisionBusiness(env, tennisTemplate.profile, tennisTemplate.id, "template");
  // Directly insert an expired row (bypassing the DO) to test exclusion.
  await env.DB.prepare(
    "INSERT INTO businesses (slug, name, template, expires_at) VALUES (?, ?, ?, ?)",
  ).bind("expired-ghost-biz", "Expired Ghost Shop", "barber", "2020-01-01T00:00").run();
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
  return SELF.fetch("https://example.com/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("GET /api/businesses", () => {
  it("lists provisioned businesses with endpoint URLs", async () => {
    const res = await SELF.fetch("https://example.com/api/businesses");
    expect(res.status).toBe(200);
    const { businesses } = (await res.json()) as any;
    const slugs = businesses.map((b: any) => b.slug);
    expect(slugs).toContain(barberSlug);
    expect(slugs).toContain(tennisSlug);
    const barber = businesses.find((b: any) => b.slug === barberSlug);
    expect(barber.name).toBe("Iron & Oak Barbers");
    expect(barber.profession).toBe("barber");
    expect(barber.endpoints.mcp).toBe(`https://example.com/mcp/${barberSlug}`);
    expect(barber.endpoints.rest).toBe(`https://example.com/api/b/${barberSlug}`);
    expect(barber.endpoints.llmsTxt).toBe(`https://example.com/b/${barberSlug}/llms.txt`);
  });

  it("filters by q against part of the business name", async () => {
    const res = await SELF.fetch("https://example.com/api/businesses?q=Iron");
    const { businesses } = (await res.json()) as any;
    expect(businesses.some((b: any) => b.slug === barberSlug)).toBe(true);
    expect(businesses.some((b: any) => b.slug === tennisSlug)).toBe(false);
  });

  it("filters by profession", async () => {
    const res = await SELF.fetch("https://example.com/api/businesses?profession=barber");
    const { businesses } = (await res.json()) as any;
    expect(businesses.length).toBeGreaterThan(0);
    expect(businesses.every((b: any) => b.profession === "barber")).toBe(true);
    expect(businesses.some((b: any) => b.slug === barberSlug)).toBe(true);
  });

  it("excludes expired businesses", async () => {
    const res = await SELF.fetch("https://example.com/api/businesses?q=Ghost");
    const { businesses } = (await res.json()) as any;
    expect(businesses.some((b: any) => b.slug === "expired-ghost-biz")).toBe(false);
  });
});

describe("root GET /llms.txt", () => {
  it("describes the platform for agents", async () => {
    const res = await SELF.fetch("https://example.com/llms.txt");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("/api/businesses");
    expect(text).toContain("/mcp");
    expect(text).toContain("YYYY-MM-DDTHH:MM");
    expect(text.split("\n").length).toBeLessThan(45);
  });
});

describe("Platform MCP (/mcp)", () => {
  it("initialize → tools/list → tools/call round trip", async () => {
    const initRes = await mcpRequest({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    expect(initRes.status).toBe(200);
    const sessionId = initRes.headers.get("mcp-session-id");
    expect(sessionId).toBeTruthy();

    await mcpRequest({ jsonrpc: "2.0", method: "notifications/initialized" }, sessionId!);

    const listRes = await mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, sessionId!);
    const list = await parseMcpBody(listRes);
    const names = list.result.tools.map((t: any) => t.name).sort();
    expect(names).toEqual(["get_business", "list_professions", "search_businesses"]);

    const searchRes = await mcpRequest({
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "search_businesses", arguments: { query: "Iron" } },
    }, sessionId!);
    const search = await parseMcpBody(searchRes);
    const searchPayload = JSON.parse(search.result.content[0].text);
    expect(searchPayload.businesses.some((b: any) => b.slug === barberSlug)).toBe(true);

    const getRes = await mcpRequest({
      jsonrpc: "2.0", id: 4, method: "tools/call",
      params: { name: "get_business", arguments: { slug: barberSlug } },
    }, sessionId!);
    const get = await parseMcpBody(getRes);
    const getPayload = JSON.parse(get.result.content[0].text);
    expect(getPayload.profile.name).toBe("Iron & Oak Barbers");

    const missingRes = await mcpRequest({
      jsonrpc: "2.0", id: 5, method: "tools/call",
      params: { name: "get_business", arguments: { slug: "totally-unknown-slug" } },
    }, sessionId!);
    const missing = await parseMcpBody(missingRes);
    expect(missing.result.isError).toBe(true);
    expect(missing.result.content[0].text).toContain("expired");

    const professionsRes = await mcpRequest({
      jsonrpc: "2.0", id: 6, method: "tools/call",
      params: { name: "list_professions", arguments: {} },
    }, sessionId!);
    const professions = await parseMcpBody(professionsRes);
    const professionsPayload = JSON.parse(professions.result.content[0].text);
    const barberEntry = professionsPayload.professions.find((p: any) => p.id === "barber");
    expect(barberEntry).toBeTruthy();
    expect(barberEntry.activeCount).toBeGreaterThanOrEqual(1);
  });
});
