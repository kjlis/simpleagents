import { env, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { profileSchema } from "../src/profile-schema";
import { TEMPLATES } from "../src/templates";

/**
 * Generate a minimal but structurally valid PDF containing the given ASCII
 * text. The xref byte-offsets are computed on the fly so pdfjs-dist can
 * parse it without falling back to the slow "index all objects" mode.
 */
function makeMinimalPdf(text: string): Uint8Array {
  const raw = `BT /F1 12 Tf 100 700 Td (${text}) Tj ET`;
  const stream = `<< /Length ${raw.length} >>\nstream\n${raw}\nendstream`;

  let body = "%PDF-1.4\n";
  const offs = new Array(6).fill(0);

  offs[1] = body.length;
  body += `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  offs[2] = body.length;
  body += `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`;
  offs[3] = body.length;
  body += `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n`;
  offs[4] = body.length;
  body += `4 0 obj\n${stream}\nendobj\n`;
  offs[5] = body.length;
  body += `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;

  const xrefOffset = body.length;
  body += `xref\n0 6\n`;
  body += `0000000000 65535 f \n`;
  for (let i = 1; i <= 5; i++) {
    body += `${String(offs[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(body);
}

describe("profileSchema", () => {
  it("accepts every template profile", () => {
    for (const t of TEMPLATES) expect(profileSchema.safeParse(t.profile).success).toBe(true);
  });
  it("rejects bad hours and bad durations", () => {
    const bad = structuredClone(TEMPLATES[0].profile) as any;
    bad.hours.mon = { open: "18:00", close: "09:00" };
    expect(profileSchema.safeParse(bad).success).toBe(false);
    const bad2 = structuredClone(TEMPLATES[0].profile) as any;
    bad2.services[0].durationMinutes = 7;
    expect(profileSchema.safeParse(bad2).success).toBe(false);
  });
});

describe("wizard endpoints", () => {
  it("POST /api/wizard/template provisions a working business", async () => {
    const res = await SELF.fetch("https://example.com/api/wizard/template", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: "barber" }),
    });
    expect(res.status).toBe(201);
    const { slug } = await res.json() as any;
    expect(slug).toMatch(/^iron-oak-barbers-[a-z0-9]{8}$/);

    const info = await SELF.fetch(`https://example.com/api/b/${slug}/info`);
    expect(info.status).toBe(200);

    const row = await env.DB.prepare("SELECT * FROM businesses WHERE slug = ?").bind(slug).first();
    expect(row?.template).toBe("barber");

    const evt = await env.DB.prepare("SELECT meta FROM events WHERE name = 'business_created' AND slug = ?")
      .bind(slug).first<{ meta: string }>();
    expect(JSON.parse(evt!.meta)).toEqual({ template: "barber", path: "template" });
  });

  it("unknown template → 404", async () => {
    const res = await SELF.fetch("https://example.com/api/wizard/template", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: "spaceport" }),
    });
    expect(res.status).toBe(404);
  });

  it("POST /api/wizard/provision validates profile", async () => {
    const good = await SELF.fetch("https://example.com/api/wizard/provision", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: TEMPLATES[2].profile }),
    });
    expect(good.status).toBe(201);

    const bad = await SELF.fetch("https://example.com/api/wizard/provision", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: { name: "x" } }),
    });
    expect(bad.status).toBe(422);
  });
});

describe("wizard pdf + chat", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => {
      throw new Error("unmocked fetch in wizard.test.ts — stub fetch in your test");
    });
  });

  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("POST /api/wizard/chat returns a follow-up question when model replies with text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: "What services do you offer?" } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )),
    ));
    const res = await SELF.fetch("https://example.com/api/wizard/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "I run a nail studio" }] }),
    });
    expect(res.status).toBe(200);
    expect((await res.json() as any).message).toContain("services");
  });

  it("POST /api/wizard/chat returns a profile when model calls finalize_profile", async () => {
    const profile = TEMPLATES[2].profile;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => {
      const p = TEMPLATES[2].profile;
      return Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
          { id: "t1", type: "function", function: { name: "finalize_profile", arguments: JSON.stringify({ profile: p }) } },
        ] } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ));
    }));
    const res = await SELF.fetch("https://example.com/api/wizard/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "done, that is everything" }] }),
    });
    const body = await res.json() as any;
    expect(body.profile.name).toBe(profile.name);
  });

  it("POST /api/wizard/chat rejects over-long conversations", async () => {
    const messages = Array.from({ length: 20 }, () => ({ role: "user" as const, content: "hi" }));
    const res = await SELF.fetch("https://example.com/api/wizard/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
    });
    expect(res.status).toBe(422);
  });

  it("POST /api/wizard/chat returns friendly message when finalize_profile has malformed JSON arguments", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
          { id: "t1", type: "function", function: { name: "finalize_profile", arguments: "not-json{{{" } },
        ] } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )),
    ));
    const res = await SELF.fetch("https://example.com/api/wizard/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "done" }] }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.message).toBe("I couldn't finalize that yet — could you clarify your services and their prices?");
  });

  it("POST /api/wizard/pdf rejects a non-pdf upload", async () => {
    const form = new FormData();
    form.set("file", new File(["not a pdf"], "menu.txt", { type: "text/plain" }));
    const res = await SELF.fetch("https://example.com/api/wizard/pdf", { method: "POST", body: form });
    expect(res.status).toBe(422);
  });

  it("POST /api/wizard/pdf returns profile when LLM responds with markdown-fenced JSON", async () => {
    const profile = TEMPLATES[0].profile;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: `\`\`\`json\n${JSON.stringify(profile)}\n\`\`\`` } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )),
    ));
    const pdfBytes = makeMinimalPdf("Nail Studio open Monday to Friday nine to six manicure pedicure services");
    const form = new FormData();
    form.set("file", new File([pdfBytes], "menu.pdf", { type: "application/pdf" }));
    const res = await SELF.fetch("https://example.com/api/wizard/pdf", { method: "POST", body: form });
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.profile.name).toBe(profile.name);
  });

  it("POST /api/wizard/pdf returns 422 when LLM responds with truly invalid JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(
        JSON.stringify({ choices: [{ message: { role: "assistant", content: "not valid json {{{{" } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )),
    ));
    const pdfBytes = makeMinimalPdf("Nail Studio open Monday to Friday nine to six manicure pedicure services");
    const form = new FormData();
    form.set("file", new File([pdfBytes], "menu.pdf", { type: "application/pdf" }));
    const res = await SELF.fetch("https://example.com/api/wizard/pdf", { method: "POST", body: form });
    expect(res.status).toBe(422);
    const body = await res.json() as any;
    expect(body.error).toContain("Couldn't extract a valid service list");
  });
});
