# Simple Agents MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A landing page + live demo where a visitor creates a demo business (template / PDF / chat), gets a real MCP + REST agent surface for it, and watches an AI agent find and book a free slot on a live calendar.

**Architecture:** One Cloudflare Worker project. A `BusinessAgent` Durable Object per business (keyed by slug) holds profile, bookings, and query counts, and pushes live updates to the browser via the Agents SDK WebSocket state sync. A `BusinessMcp` (`McpAgent`) serves MCP sessions; the business slug is passed via `ctx.props` from the URL, and every MCP tool delegates to the `BusinessAgent` via `getAgentByName`. REST, wizard, waitlist routes are Hono handlers in the same Worker. All LLM calls (PDF extraction, chat wizard, embedded agent) go through OpenRouter with per-feature model config. The UI is a Vite + React SPA served as Worker static assets.

**Tech Stack:** Cloudflare Workers, `agents` (Agents SDK), `@modelcontextprotocol/sdk`, Hono, Zod, D1, `unpdf`, OpenRouter API, Vite, React, react-router-dom, FullCalendar (`@fullcalendar/react` + `@fullcalendar/timegrid`), Tailwind CSS v4, Vitest + `@cloudflare/vitest-pool-workers`.

**Spec:** `docs/superpowers/specs/2026-07-02-simple-agents-mvp-design.md` — read it before starting any task.

## Global Constraints

- **Time format:** ALL times are business-local naive ISO strings with minute precision: `"2026-07-03T09:00"` (dates: `"2026-07-03"`). No timezone suffixes anywhere. Lexicographic comparison == chronological comparison. Documented to agents as "business local time".
- **Single-resource booking model:** a booking blocks the whole business (one chair/court). Any service's booking conflicts with any other. This is a deliberate demo simplification.
- **Demo businesses expire after 7 days.** Expired/unknown business → HTTP 410 with `{ "error": "This demo business expired. Create a new one at the homepage." }`.
- **Service price is a display string** (e.g. `"$25"`), never a number. Duration is a number of minutes.
- **LLM calls:** only via `chatCompletion()` in `src/llm.ts` (OpenRouter). Model IDs come from env vars `MODEL_EXTRACTION`, `MODEL_WIZARD`, `MODEL_AGENT` with in-code defaults. Never hardcode a model ID elsewhere. Tests NEVER hit the network — use `fetchMock` from `cloudflare:test`.
- **Secrets:** `OPENROUTER_API_KEY` (required), `TURNSTILE_SECRET` + `TURNSTILE_SITE_KEY` (optional — when unset, Turnstile verification is skipped so local dev works). Local dev secrets go in `.dev.vars` (gitignored).
- **English-only copy. MIT/Apache-licensed dependencies only** (FullCalendar: use only the MIT core packages `@fullcalendar/core`, `@fullcalendar/react`, `@fullcalendar/timegrid` — no premium plugins).
- **TDD for all worker logic.** Run `npx vitest run` after every task. UI tasks verify with `npm run build` + manual smoke via `npm run dev`.
- **Commit after every task** (and at each commit step inside tasks).
- After changing `wrangler.jsonc`, regenerate types: `npx wrangler types` (writes `worker-configuration.d.ts`, which defines the `Env` interface — do not hand-edit it).
- **Known accepted limitation (do not fix):** the Agents SDK state sync lets a connected client call `setState`; a malicious visitor could corrupt their own demo business. Acceptable: data is ephemeral and per-visitor.

## File Structure

```
wrangler.jsonc                  # Worker config: DOs, D1, assets, vars
package.json                    # single package: worker + UI
vite.config.ts                  # UI build (root: ui/, out: dist/client)
vitest.config.ts                # @cloudflare/vitest-pool-workers
migrations/0001_init.sql        # D1: waitlist, businesses, events
src/server.ts                   # Worker entry: MCP routing, routeAgentRequest, Hono app
src/types.ts                    # shared domain types (also imported by UI)
src/slots.ts                    # pure slot engine
src/seed.ts                     # deterministic sample-booking generator
src/templates.ts                # 12 business templates (data only)
src/profile-schema.ts           # Zod schema for BusinessProfile
src/business-agent.ts           # BusinessAgent Durable Object
src/business-mcp.ts             # BusinessMcp (McpAgent)
src/tools.ts                    # shared tool definitions + executor (MCP + embedded agent)
src/rest.ts                     # REST API + llms.txt + openapi.json (Hono sub-app)
src/llm.ts                      # OpenRouter client + per-feature model config
src/wizard.ts                   # wizard endpoints (template/pdf/chat/provision)
src/embedded-agent.ts           # embedded agent SSE tool loop
src/waitlist.ts                 # waitlist + stats + event logging
tests/*.test.ts                 # one test file per src module
tests/apply-migrations.ts       # D1 migration setup for tests
tests/env.d.ts                  # cloudflare:test env typing
ui/index.html                   # SPA shell
ui/src/main.tsx, App.tsx        # router: / , /demo , /b/:slug
ui/src/pages/Landing.tsx
ui/src/pages/Wizard.tsx
ui/src/pages/Business.tsx
ui/src/components/CalendarView.tsx
ui/src/components/AgentChat.tsx
ui/src/components/ConnectPanel.tsx
ui/src/lib/api.ts               # typed fetch helpers + SSE reader
```

---

### Task 1: Project scaffold + test harness

**Files:**
- Create: `package.json`, `wrangler.jsonc`, `tsconfig.json`, `vitest.config.ts`, `src/server.ts`, `tests/health.test.ts`, `tests/env.d.ts`, `.dev.vars.example`
- Modify: `.gitignore` (append `.dev.vars`, `dist/`, `worker-configuration.d.ts`)

**Interfaces:**
- Produces: Worker entry `src/server.ts` with a Hono app exposing `GET /health` → `{ ok: true }`; test harness that later tasks extend. `Env` type generated by `wrangler types`.

- [ ] **Step 1: Init package and install dependencies**

```bash
npm init -y
npm i agents @modelcontextprotocol/sdk hono zod unpdf
npm i -D wrangler typescript vitest @cloudflare/vitest-pool-workers @types/node
```

- [ ] **Step 2: Write `wrangler.jsonc`**

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "simple-agents",
  "main": "src/server.ts",
  "compatibility_date": "2026-06-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./dist/client",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*", "/mcp/*", "/agents/*", "/b/*/llms.txt", "/health"]
  },
  "durable_objects": {
    "bindings": [
      { "name": "BusinessAgent", "class_name": "BusinessAgent" },
      { "name": "BusinessMcp", "class_name": "BusinessMcp" }
    ]
  },
  "migrations": [
    { "tag": "v1", "new_sqlite_classes": ["BusinessAgent", "BusinessMcp"] }
  ],
  "d1_databases": [
    { "binding": "DB", "database_name": "simple-agents-db", "database_id": "placeholder-set-in-deploy-task" }
  ],
  "vars": {
    "MODEL_EXTRACTION": "google/gemini-2.5-flash",
    "MODEL_WIZARD": "google/gemini-2.5-flash",
    "MODEL_AGENT": "anthropic/claude-sonnet-4.6"
  },
  "observability": { "enabled": true }
}
```

Note: `dist/client` must exist for wrangler commands to work before the UI exists: `mkdir -p dist/client && echo '<h1>placeholder</h1>' > dist/client/index.html`.

- [ ] **Step 3: Write `tsconfig.json`**

```jsonc
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "types": ["@cloudflare/workers-types/2023-07-01", "./worker-configuration.d.ts"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "jsx": "react-jsx"
  },
  "include": ["src/**/*", "tests/**/*"]
}
```

If `@cloudflare/workers-types` isn't installed by the toolchain, drop that entry — `worker-configuration.d.ts` from `wrangler types` includes runtime types in current wrangler versions.

- [ ] **Step 4: Write minimal `src/server.ts`**

```typescript
import { Hono } from "hono";

const app = new Hono<{ Bindings: Env }>();
app.get("/health", (c) => c.json({ ok: true }));

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
```

- [ ] **Step 5: Write `vitest.config.ts` and test typing**

```typescript
// vitest.config.ts
import path from "node:path";
import { defineWorkersConfig, readD1Migrations } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations(path.join(__dirname, "migrations"));
  return {
    test: {
      setupFiles: ["./tests/apply-migrations.ts"],
      poolOptions: {
        workers: {
          wrangler: { configPath: "./wrangler.jsonc" },
          miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
        },
      },
    },
  };
});
```

```typescript
// tests/env.d.ts
import type { D1Migration } from "@cloudflare/vitest-pool-workers/config";
declare module "cloudflare:test" {
  interface ProvidedEnv extends Env {
    TEST_MIGRATIONS: D1Migration[];
  }
}
```

```typescript
// tests/apply-migrations.ts
import { applyD1Migrations, env } from "cloudflare:test";
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
```

Create an empty migrations dir with a no-op first migration so the harness works before Task 9:

```bash
mkdir -p migrations
printf -- "-- placeholder, replaced in wizard task\nSELECT 1;\n" > migrations/0000_placeholder.sql
```

- [ ] **Step 6: Write the failing health test**

```typescript
// tests/health.test.ts
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("health", () => {
  it("responds ok", async () => {
    const res = await SELF.fetch("https://example.com/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
```

- [ ] **Step 7: Generate types and run the test**

```bash
npx wrangler types
npx vitest run
```
Expected: PASS (1 test). If module resolution fails on `cloudflare:test`, check vitest + pool versions are current.

- [ ] **Step 8: Add scripts to `package.json`, create `.dev.vars.example`, update `.gitignore`**

```jsonc
// package.json scripts
{
  "scripts": {
    "dev": "wrangler dev",
    "test": "vitest run",
    "types": "wrangler types",
    "deploy": "npm run build && wrangler deploy",
    "build": "vite build"
  }
}
```

`.dev.vars.example`:
```
OPENROUTER_API_KEY=sk-or-...
# TURNSTILE_SECRET=
# TURNSTILE_SITE_KEY=
```

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "chore: scaffold Worker project with vitest-pool-workers harness"
```

---

### Task 2: Domain types + slot engine

**Files:**
- Create: `src/types.ts`, `src/slots.ts`
- Test: `tests/slots.test.ts`

**Interfaces:**
- Produces (consumed by everything downstream):

```typescript
// src/types.ts — exact content
export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

export interface DayHours { open: string; close: string } // "09:00" / "17:00"
export type WeeklyHours = Record<Weekday, DayHours | null>; // null = closed

export interface Service {
  id: string;              // kebab-case, unique within business
  name: string;
  durationMinutes: number;
  price: string;           // display string, e.g. "$25"
  description?: string;
}

export interface BusinessProfile {
  name: string;
  description: string;
  services: Service[];
  hours: WeeklyHours;
}

export interface Booking {
  id: string;
  serviceId: string;
  serviceName: string;
  start: string;           // "2026-07-03T09:00" (naive local)
  end: string;
  customerName: string;
  seeded: boolean;         // true = sample booking created at provisioning
}

export interface Slot { start: string; end: string }

export interface BusinessState {
  profile: BusinessProfile;
  bookings: Booking[];
  queryCount: number;
  createdAt: string;
  expiresAt: string;
}

export interface AgentActivityEvent {
  type: "agent_activity";
  tool: "get_business_info" | "list_services" | "check_availability" | "book_appointment";
  source: "embedded" | "external";
  range?: { start: string; end: string };
  at: string;
}
```

- `src/slots.ts` exports (exact signatures):
  - `WEEKDAYS: readonly Weekday[]` — `["sun","mon","tue","wed","thu","fri","sat"]` (indexable by `Date.getUTCDay()`)
  - `weekdayOf(dateStr: string): Weekday`
  - `addDays(dateStr: string, n: number): string`
  - `addMinutes(iso: string, minutes: number): string`
  - `overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean`
  - `freeSlotsForDay(profile: BusinessProfile, bookings: Booking[], serviceId: string, dateStr: string, nowIso: string): Slot[]`
  - `freeSlots(profile: BusinessProfile, bookings: Booking[], serviceId: string, fromDate: string, days: number, nowIso: string): Slot[]`

- [ ] **Step 1: Write `src/types.ts`** exactly as above.

- [ ] **Step 2: Write failing tests**

```typescript
// tests/slots.test.ts
import { describe, expect, it } from "vitest";
import { addDays, addMinutes, freeSlots, freeSlotsForDay, overlaps, weekdayOf } from "../src/slots";
import type { Booking, BusinessProfile } from "../src/types";

const profile: BusinessProfile = {
  name: "Test Cuts",
  description: "test barber",
  services: [
    { id: "haircut", name: "Haircut", durationMinutes: 30, price: "$25" },
    { id: "shave", name: "Shave", durationMinutes: 60, price: "$40" },
  ],
  hours: {
    mon: { open: "09:00", close: "12:00" },
    tue: { open: "09:00", close: "17:00" },
    wed: null, thu: null, fri: null, sat: null, sun: null,
  },
};

const NOW = "2026-07-01T00:00"; // a Wednesday

describe("date helpers", () => {
  it("weekdayOf", () => {
    expect(weekdayOf("2026-07-06")).toBe("mon");
    expect(weekdayOf("2026-07-05")).toBe("sun");
  });
  it("addDays crosses month boundaries", () => {
    expect(addDays("2026-07-31", 1)).toBe("2026-08-01");
  });
  it("addMinutes", () => {
    expect(addMinutes("2026-07-06T09:00", 30)).toBe("2026-07-06T09:30");
    expect(addMinutes("2026-07-06T23:45", 30)).toBe("2026-07-07T00:15");
  });
  it("overlaps", () => {
    expect(overlaps("2026-07-06T09:00", "2026-07-06T10:00", "2026-07-06T09:30", "2026-07-06T10:30")).toBe(true);
    expect(overlaps("2026-07-06T09:00", "2026-07-06T10:00", "2026-07-06T10:00", "2026-07-06T11:00")).toBe(false);
  });
});

describe("freeSlotsForDay", () => {
  it("generates duration-aligned slots within hours", () => {
    const slots = freeSlotsForDay(profile, [], "haircut", "2026-07-06", NOW); // mon 09-12
    expect(slots).toHaveLength(6); // 09:00..11:30 at 30min
    expect(slots[0]).toEqual({ start: "2026-07-06T09:00", end: "2026-07-06T09:30" });
    expect(slots[5]).toEqual({ start: "2026-07-06T11:30", end: "2026-07-06T12:00" });
  });
  it("longer service yields fewer slots", () => {
    expect(freeSlotsForDay(profile, [], "shave", "2026-07-06", NOW)).toHaveLength(3);
  });
  it("closed day yields none", () => {
    expect(freeSlotsForDay(profile, [], "haircut", "2026-07-08", NOW)).toHaveLength(0);
  });
  it("any booking blocks all services (single resource)", () => {
    const bookings: Booking[] = [{
      id: "b1", serviceId: "shave", serviceName: "Shave",
      start: "2026-07-06T09:30", end: "2026-07-06T10:30", customerName: "X", seeded: true,
    }];
    const slots = freeSlotsForDay(profile, bookings, "haircut", "2026-07-06", NOW);
    expect(slots.map((s) => s.start)).toEqual([
      "2026-07-06T09:00", "2026-07-06T10:30", "2026-07-06T11:00", "2026-07-06T11:30",
    ]);
  });
  it("filters slots in the past relative to nowIso", () => {
    const slots = freeSlotsForDay(profile, [], "haircut", "2026-07-06", "2026-07-06T10:15");
    expect(slots[0].start).toBe("2026-07-06T10:30");
  });
  it("unknown service throws", () => {
    expect(() => freeSlotsForDay(profile, [], "nope", "2026-07-06", NOW)).toThrow("UNKNOWN_SERVICE");
  });
});

describe("freeSlots (multi-day)", () => {
  it("spans days and skips closed ones", () => {
    const slots = freeSlots(profile, [], "haircut", "2026-07-06", 3, NOW); // mon+tue open, wed closed
    const days = new Set(slots.map((s) => s.start.slice(0, 10)));
    expect(days).toEqual(new Set(["2026-07-06", "2026-07-07"]));
    expect(slots.length).toBe(6 + 16);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run tests/slots.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 4: Implement `src/slots.ts`**

```typescript
import type { Booking, BusinessProfile, Slot, Weekday } from "./types";

export const WEEKDAYS: readonly Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function weekdayOf(dateStr: string): Weekday {
  return WEEKDAYS[new Date(`${dateStr}T00:00:00Z`).getUTCDay()];
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function addMinutes(iso: string, minutes: number): string {
  const d = new Date(`${iso}:00Z`);
  return new Date(d.getTime() + minutes * 60_000).toISOString().slice(0, 16);
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function freeSlotsForDay(
  profile: BusinessProfile,
  bookings: Booking[],
  serviceId: string,
  dateStr: string,
  nowIso: string,
): Slot[] {
  const service = profile.services.find((s) => s.id === serviceId);
  if (!service) throw new Error("UNKNOWN_SERVICE");
  const hours = profile.hours[weekdayOf(dateStr)];
  if (!hours) return [];

  const dayStart = `${dateStr}T${hours.open}`;
  const dayEnd = `${dateStr}T${hours.close}`;
  const slots: Slot[] = [];
  for (let start = dayStart; addMinutes(start, service.durationMinutes) <= dayEnd; start = addMinutes(start, service.durationMinutes)) {
    const end = addMinutes(start, service.durationMinutes);
    if (start < nowIso) continue;
    const blocked = bookings.some((b) => overlaps(start, end, b.start, b.end));
    if (!blocked) slots.push({ start, end });
  }
  return slots;
}

export function freeSlots(
  profile: BusinessProfile,
  bookings: Booking[],
  serviceId: string,
  fromDate: string,
  days: number,
  nowIso: string,
): Slot[] {
  const out: Slot[] = [];
  for (let i = 0; i < days; i++) {
    out.push(...freeSlotsForDay(profile, bookings, serviceId, addDays(fromDate, i), nowIso));
  }
  return out;
}
```

- [ ] **Step 5: Run tests** — `npx vitest run tests/slots.test.ts` — Expected: PASS (all).

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat: domain types and pure slot engine"`

---

### Task 3: Deterministic sample-booking seeder

**Files:**
- Create: `src/seed.ts`
- Test: `tests/seed.test.ts`

**Interfaces:**
- Consumes: `freeSlotsForDay`, `addDays`, `weekdayOf` from `src/slots.ts`; types from `src/types.ts`.
- Produces: `seedBookings(profile: BusinessProfile, slug: string, fromDate: string, days: number, nowIso: string): Booking[]` — deterministic for a given slug; ~50% occupancy per open day; includes one contiguous fully-booked afternoon block on the first open day. Also exports `hashString(s: string): number` and `mulberry32(seed: number): () => number`.

- [ ] **Step 1: Write failing tests**

```typescript
// tests/seed.test.ts
import { describe, expect, it } from "vitest";
import { seedBookings } from "../src/seed";
import { freeSlotsForDay, overlaps, weekdayOf, addDays } from "../src/slots";
import type { BusinessProfile } from "../src/types";

const profile: BusinessProfile = {
  name: "Sunny Court Tennis",
  description: "test",
  services: [
    { id: "court-1h", name: "Court rental (1h)", durationMinutes: 60, price: "$30" },
    { id: "lesson", name: "Private lesson", durationMinutes: 60, price: "$70" },
  ],
  hours: {
    mon: { open: "08:00", close: "20:00" }, tue: { open: "08:00", close: "20:00" },
    wed: { open: "08:00", close: "20:00" }, thu: { open: "08:00", close: "20:00" },
    fri: { open: "08:00", close: "20:00" }, sat: { open: "09:00", close: "18:00" },
    sun: null,
  },
};
const FROM = "2026-07-06";
const NOW = "2026-07-06T00:00";

describe("seedBookings", () => {
  it("is deterministic per slug", () => {
    const a = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    const b = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    expect(a).toEqual(b);
    const c = seedBookings(profile, "other-slug-ffff", FROM, 7, NOW);
    expect(JSON.stringify(c)).not.toEqual(JSON.stringify(a));
  });

  it("produces no overlapping bookings, all inside business hours, all seeded", () => {
    const bookings = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    expect(bookings.length).toBeGreaterThan(10);
    for (const b of bookings) {
      expect(b.seeded).toBe(true);
      const hours = profile.hours[weekdayOf(b.start.slice(0, 10))]!;
      expect(b.start.slice(11) >= hours.open).toBe(true);
      expect(b.end.slice(0, 10) === b.start.slice(0, 10) && b.end.slice(11) <= hours.close).toBe(true);
      for (const other of bookings) {
        if (other.id === b.id) continue;
        expect(overlaps(b.start, b.end, other.start, other.end)).toBe(false);
      }
    }
  });

  it("roughly half-books each open day (30-70% occupancy)", () => {
    const bookings = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    for (let i = 0; i < 6; i++) { // mon..sat open
      const day = addDays(FROM, i);
      const mins = bookings.filter((b) => b.start.startsWith(day))
        .reduce((acc, b) => acc + (new Date(`${b.end}:00Z`).getTime() - new Date(`${b.start}:00Z`).getTime()) / 60000, 0);
      const hours = profile.hours[weekdayOf(day)]!;
      const openMins = (Number(hours.close.slice(0, 2)) * 60 + Number(hours.close.slice(3))) -
                       (Number(hours.open.slice(0, 2)) * 60 + Number(hours.open.slice(3)));
      expect(mins / openMins).toBeGreaterThanOrEqual(0.3);
      expect(mins / openMins).toBeLessThanOrEqual(0.75);
    }
  });

  it("fully books an afternoon stretch on the first open day", () => {
    const bookings = seedBookings(profile, "sunny-court-abc1", FROM, 7, NOW);
    // 15:00-18:00 on day 1 must have zero free slots for the shortest service
    const free = freeSlotsForDay(profile, bookings, "court-1h", FROM, NOW)
      .filter((s) => s.start >= `${FROM}T15:00` && s.end <= `${FROM}T18:00`);
    expect(free).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run to verify FAIL** — `npx vitest run tests/seed.test.ts`

- [ ] **Step 3: Implement `src/seed.ts`**

```typescript
import { addDays, addMinutes, freeSlotsForDay, weekdayOf } from "./slots";
import type { Booking, BusinessProfile } from "./types";

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUSTOMER_NAMES = ["Anna K.", "Marcus T.", "Sofia L.", "James P.", "Nina R.", "Oliver W.", "Maya S.", "Leo B."];

function minutesBetween(a: string, b: string): number {
  return Number(b.slice(0, 2)) * 60 + Number(b.slice(3)) - (Number(a.slice(0, 2)) * 60 + Number(a.slice(3)));
}

export function seedBookings(
  profile: BusinessProfile,
  slug: string,
  fromDate: string,
  days: number,
  nowIso: string,
): Booking[] {
  const rand = mulberry32(hashString(slug));
  const bookings: Booking[] = [];
  const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];

  const add = (serviceId: string, start: string) => {
    const service = profile.services.find((s) => s.id === serviceId)!;
    bookings.push({
      id: `seed-${start}`,
      serviceId,
      serviceName: service.name,
      start,
      end: addMinutes(start, service.durationMinutes),
      customerName: pick(CUSTOMER_NAMES),
      seeded: true,
    });
  };

  // one fully-booked afternoon stretch (15:00 → 18:00 or close) on the first open day
  const shortest = [...profile.services].sort((a, b) => a.durationMinutes - b.durationMinutes)[0];
  for (let i = 0; i < days; i++) {
    const day = addDays(fromDate, i);
    const hours = profile.hours[weekdayOf(day)];
    if (!hours) continue;
    const blockEnd = hours.close < "18:00" ? hours.close : "18:00";
    let t = hours.open > "15:00" ? hours.open : "15:00";
    while (addMinutes(`${day}T${t}`, shortest.durationMinutes).slice(11) <= blockEnd &&
           addMinutes(`${day}T${t}`, shortest.durationMinutes).slice(0, 10) === day) {
      add(shortest.id, `${day}T${t}`);
      t = addMinutes(`${day}T${t}`, shortest.durationMinutes).slice(11);
    }
    break; // only the first open day
  }

  // fill each open day to ~50% occupancy
  for (let i = 0; i < days; i++) {
    const day = addDays(fromDate, i);
    const hours = profile.hours[weekdayOf(day)];
    if (!hours) continue;
    const openMins = minutesBetween(hours.open, hours.close);
    const booked = () => bookings
      .filter((b) => b.start.startsWith(day))
      .reduce((acc, b) => acc + minutesBetween(b.start.slice(11), b.end.slice(0, 10) === day ? b.end.slice(11) : hours.close), 0);
    let guard = 0;
    while (booked() / openMins < 0.5 && guard++ < 40) {
      const service = pick(profile.services);
      const slots = freeSlotsForDay(profile, bookings, service.id, day, nowIso);
      if (slots.length === 0) break;
      add(service.id, pick(slots).start);
    }
  }

  return bookings.sort((a, b) => (a.start < b.start ? -1 : 1));
}
```

- [ ] **Step 4: Run tests** — `npx vitest run tests/seed.test.ts` — Expected: PASS. If the occupancy band fails for edge profiles, adjust the `0.5` target or the test band — the invariants that matter are: deterministic, no overlaps, inside hours, a blocked afternoon.

- [ ] **Step 5: Run the whole suite** — `npx vitest run` — Expected: PASS.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat: deterministic sample-booking seeder"`

---

### Task 4: Business templates (12 professions)

**Files:**
- Create: `src/templates.ts`
- Test: `tests/templates.test.ts`

**Interfaces:**
- Consumes: `BusinessProfile`, `WeeklyHours` from `src/types.ts`.
- Produces:

```typescript
export interface BusinessTemplate { id: string; label: string; emoji: string; profile: BusinessProfile }
export const TEMPLATES: BusinessTemplate[]; // exactly 12
export function templateById(id: string): BusinessTemplate | undefined;
```

- [ ] **Step 1: Write failing test**

```typescript
// tests/templates.test.ts
import { describe, expect, it } from "vitest";
import { TEMPLATES, templateById } from "../src/templates";

describe("templates", () => {
  it("has 12 templates with unique ids", () => {
    expect(TEMPLATES).toHaveLength(12);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(12);
  });
  it("every template has 3-6 services with valid durations and unique service ids", () => {
    for (const t of TEMPLATES) {
      expect(t.profile.services.length).toBeGreaterThanOrEqual(3);
      expect(t.profile.services.length).toBeLessThanOrEqual(6);
      expect(new Set(t.profile.services.map((s) => s.id)).size).toBe(t.profile.services.length);
      for (const s of t.profile.services) {
        expect(s.durationMinutes).toBeGreaterThanOrEqual(15);
        expect(s.durationMinutes % 15).toBe(0);
        expect(s.price).toMatch(/\d/);
      }
      const openDays = Object.values(t.profile.hours).filter(Boolean);
      expect(openDays.length).toBeGreaterThanOrEqual(5);
      for (const h of openDays) expect(h!.open < h!.close).toBe(true);
    }
  });
  it("templateById works", () => {
    expect(templateById("tennis-club")?.label).toContain("Tennis");
    expect(templateById("nope")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run to verify FAIL**, then **Step 3: Implement `src/templates.ts`**

Use this helper and structure; fill all 12 templates with realistic data (services below are the required minimum — keep names/prices plausible, tweak freely as long as tests pass):

```typescript
import type { BusinessProfile, DayHours, Service, WeeklyHours } from "./types";

export interface BusinessTemplate { id: string; label: string; emoji: string; profile: BusinessProfile }

const svc = (id: string, name: string, durationMinutes: number, price: string, description?: string): Service =>
  ({ id, name, durationMinutes, price, description });

const week = (weekday: DayHours | null, sat: DayHours | null, sun: DayHours | null): WeeklyHours => ({
  mon: weekday, tue: weekday, wed: weekday, thu: weekday, fri: weekday, sat, sun,
});
const h = (open: string, close: string): DayHours => ({ open, close });

export const TEMPLATES: BusinessTemplate[] = [
  { id: "tennis-club", label: "Tennis & Padel Club", emoji: "🎾", profile: {
    name: "Sunny Court Tennis Club", description: "Four outdoor courts and two padel courts. Rackets available for rent.",
    services: [
      svc("court-1h", "Tennis court rental (1h)", 60, "$30"),
      svc("padel-1h", "Padel court rental (1h)", 60, "$36"),
      svc("lesson-private", "Private lesson with a coach", 60, "$70"),
      svc("stringing", "Racket stringing", 30, "$25"),
    ],
    hours: week(h("07:00", "22:00"), h("08:00", "20:00"), h("08:00", "20:00")) } },
  { id: "barber", label: "Barber Shop", emoji: "💈", profile: {
    name: "Iron & Oak Barbers", description: "Classic cuts, hot towel shaves, walk-in friendly neighborhood barber.",
    services: [
      svc("haircut", "Haircut", 30, "$28"),
      svc("beard-trim", "Beard trim", 15, "$15"),
      svc("hot-shave", "Hot towel shave", 45, "$35"),
      svc("cut-beard", "Haircut + beard combo", 45, "$40"),
    ],
    hours: week(h("09:00", "19:00"), h("09:00", "16:00"), null) } },
  { id: "salon", label: "Hair & Beauty Salon", emoji: "💇", profile: {
    name: "Velvet Room Salon", description: "Color, styling, nails and brows in a relaxed studio.",
    services: [
      svc("cut-style", "Cut & style", 60, "$65"),
      svc("color", "Full color", 120, "$140"),
      svc("manicure", "Manicure", 45, "$35"),
      svc("brows", "Brow shaping", 30, "$25"),
    ],
    hours: week(h("10:00", "20:00"), h("09:00", "17:00"), null) } },
  { id: "restaurant", label: "Restaurant", emoji: "🍝", profile: {
    name: "Trattoria Luna", description: "Family-run Italian trattoria. Tables for 2-6, fresh pasta daily.",
    services: [
      svc("table-2", "Table for 2 (dinner)", 90, "no fee"),
      svc("table-4", "Table for 4 (dinner)", 90, "no fee"),
      svc("table-6", "Table for 6 (dinner)", 120, "no fee"),
      svc("tasting", "Chef's tasting menu (per table)", 150, "$85/person"),
    ],
    hours: week(h("12:00", "22:00"), h("12:00", "23:00"), h("12:00", "21:00")) } },
  { id: "massage", label: "Massage & Spa", emoji: "💆", profile: {
    name: "Stillwater Spa", description: "Massage therapy and spa treatments.",
    services: [
      svc("swedish-60", "Swedish massage (60 min)", 60, "$80"),
      svc("deep-60", "Deep tissue massage (60 min)", 60, "$95"),
      svc("backneck-30", "Back & neck massage (30 min)", 30, "$50"),
      svc("hotstone-90", "Hot stone massage (90 min)", 90, "$130"),
    ],
    hours: week(h("10:00", "21:00"), h("10:00", "21:00"), h("10:00", "18:00")) } },
  { id: "physio", label: "Physiotherapist", emoji: "🦵", profile: {
    name: "Motion Physio Clinic", description: "Physiotherapy, rehab and sports injury clinic.",
    services: [
      svc("assessment", "Initial assessment", 60, "$90"),
      svc("followup", "Follow-up treatment", 45, "$70"),
      svc("dry-needling", "Dry needling session", 30, "$55"),
      svc("sports-massage", "Sports massage", 45, "$65"),
    ],
    hours: week(h("08:00", "18:00"), h("09:00", "13:00"), null) } },
  { id: "dentist", label: "Dental Practice", emoji: "🦷", profile: {
    name: "Brightside Dental", description: "General and cosmetic dentistry for the whole family.",
    services: [
      svc("checkup", "Check-up & exam", 30, "$75"),
      svc("cleaning", "Hygienist cleaning", 45, "$110"),
      svc("whitening", "Teeth whitening", 60, "$250"),
      svc("filling", "Filling", 60, "$180"),
    ],
    hours: week(h("08:00", "17:00"), null, null) } },
  { id: "trainer", label: "Personal Trainer", emoji: "🏋️", profile: {
    name: "Forge Fitness Coaching", description: "1-on-1 strength and conditioning coaching.",
    services: [
      svc("pt-60", "Personal training (60 min)", 60, "$60"),
      svc("pt-30", "Express session (30 min)", 30, "$35"),
      svc("assessment", "Fitness assessment", 45, "$45"),
      svc("nutrition", "Nutrition consult", 30, "$40"),
    ],
    hours: week(h("06:00", "21:00"), h("08:00", "14:00"), null) } },
  { id: "yoga", label: "Yoga & Pilates Studio", emoji: "🧘", profile: {
    name: "North Loft Yoga", description: "Small-group and private yoga & pilates classes.",
    services: [
      svc("private-yoga", "Private yoga session", 60, "$70"),
      svc("duo-pilates", "Duo pilates (2 people)", 55, "$90"),
      svc("beginner-intro", "Beginner intro session", 45, "$40"),
      svc("meditation", "Guided meditation", 30, "$25"),
    ],
    hours: week(h("07:00", "21:00"), h("08:00", "16:00"), h("09:00", "13:00")) } },
  { id: "mechanic", label: "Car Mechanic", emoji: "🔧", profile: {
    name: "Redline Auto Garage", description: "Independent garage: servicing, diagnostics, tyres, MOT prep.",
    services: [
      svc("oil-service", "Oil & filter service", 60, "$95"),
      svc("diagnostics", "Engine diagnostics", 45, "$60"),
      svc("tyre-change", "Tyre change (4 wheels)", 45, "$50"),
      svc("full-service", "Full service", 180, "$280"),
    ],
    hours: week(h("08:00", "18:00"), h("09:00", "14:00"), null) } },
  { id: "home-services", label: "Plumber / Electrician", emoji: "🚰", profile: {
    name: "Fixwell Home Services", description: "Plumbing and electrical call-outs. Bookings reserve an arrival window.",
    services: [
      svc("plumbing-callout", "Plumbing call-out (2h window)", 120, "$120 + parts"),
      svc("electrical-callout", "Electrical call-out (2h window)", 120, "$130 + parts"),
      svc("boiler-service", "Boiler service", 90, "$110"),
      svc("safety-check", "Electrical safety check", 120, "$150"),
    ],
    hours: week(h("08:00", "18:00"), h("09:00", "13:00"), null) } },
  { id: "pet-groomer", label: "Pet Groomer", emoji: "🐩", profile: {
    name: "The Dapper Dog", description: "Grooming for dogs of all sizes; cats by arrangement.",
    services: [
      svc("wash-dry", "Wash & blow dry", 60, "$45"),
      svc("full-groom", "Full groom", 90, "$75"),
      svc("nail-trim", "Nail trim", 15, "$15"),
      svc("puppy-intro", "Puppy intro groom", 45, "$35"),
    ],
    hours: week(h("09:00", "17:00"), h("09:00", "15:00"), null) } },
];

export function templateById(id: string): BusinessTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
```

(All 12 templates must be complete data as shown — no placeholders.)

- [ ] **Step 4: Run tests** — `npx vitest run tests/templates.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: 12 business templates"`

---

### Task 5: BusinessAgent Durable Object

**Files:**
- Create: `src/business-agent.ts`
- Modify: `src/server.ts` (export the class)
- Test: `tests/business-agent.test.ts`

**Interfaces:**
- Consumes: `freeSlots`, `addMinutes`, `addDays` (`src/slots.ts`); `seedBookings` (`src/seed.ts`); types.
- Produces — class `BusinessAgent extends Agent<Env, BusinessState | null>` with public RPC methods (called via `getAgentByName(env.BusinessAgent, slug)`):
  - `provision(profile: BusinessProfile): Promise<BusinessState>`
  - `getInfo(source: "embedded" | "external"): Promise<{ profile: BusinessProfile; expiresAt: string; queryCount: number }>`
  - `listServices(source): Promise<Service[]>`
  - `checkAvailability(serviceId: string, fromDate: string, days: number, source): Promise<{ slots: Slot[] }>` (days clamped to 1..7)
  - `book(serviceId: string, start: string, customerName: string, source): Promise<Booking>`
  - `expire(): Promise<void>`
  - Errors are thrown as `Error` with message `BUSINESS_NOT_FOUND`, `UNKNOWN_SERVICE`, or `SLOT_UNAVAILABLE` — callers map to HTTP 410/404/409.
  - Every read/book increments `queryCount` (state broadcast) and broadcasts an `AgentActivityEvent` over WebSocket to connected UI clients.

- [ ] **Step 1: Write failing tests**

```typescript
// tests/business-agent.test.ts
import { env } from "cloudflare:test";
import { getAgentByName } from "agents";
import { beforeEach, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/templates";

let counter = 0;
const freshSlug = () => `test-biz-${counter++}`;
const profile = TEMPLATES[0].profile; // tennis club, open 7 days

describe("BusinessAgent", () => {
  let slug: string;
  beforeEach(() => { slug = freshSlug(); });

  it("provision seeds bookings and sets expiry 7 days out", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    const state = await stub.provision(profile);
    expect(state.profile.name).toBe(profile.name);
    expect(state.bookings.length).toBeGreaterThan(10);
    expect(state.bookings.every((b) => b.seeded)).toBe(true);
    expect(state.expiresAt > state.createdAt).toBe(true);
  });

  it("getInfo increments queryCount; unprovisioned business throws BUSINESS_NOT_FOUND", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);
    await stub.getInfo("external");
    const info = await stub.getInfo("external");
    expect(info.queryCount).toBe(2);

    const missing = await getAgentByName(env.BusinessAgent, freshSlug());
    await expect(missing.getInfo("external")).rejects.toThrow("BUSINESS_NOT_FOUND");
  });

  it("checkAvailability returns only free slots", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    const state = await stub.provision(profile);
    const { slots } = await stub.checkAvailability("court-1h", state.createdAt.slice(0, 10), 3, "external");
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      expect(state.bookings.some((b) => s.start < b.end && b.start < s.end)).toBe(false);
    }
  });

  it("book succeeds on a free slot, then rejects the same slot with SLOT_UNAVAILABLE", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    const state = await stub.provision(profile);
    const { slots } = await stub.checkAvailability("court-1h", state.createdAt.slice(0, 10), 5, "embedded");
    const target = slots[0];
    const booking = await stub.book("court-1h", target.start, "Demo Visitor", "embedded");
    expect(booking.serviceId).toBe("court-1h");
    expect(booking.seeded).toBe(false);
    await expect(stub.book("court-1h", target.start, "Someone Else", "embedded"))
      .rejects.toThrow("SLOT_UNAVAILABLE");
  });

  it("book rejects unknown service", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);
    await expect(stub.book("nope", "2026-07-06T09:00", "X", "embedded")).rejects.toThrow("UNKNOWN_SERVICE");
  });

  it("expire clears state", async () => {
    const stub = await getAgentByName(env.BusinessAgent, slug);
    await stub.provision(profile);
    await stub.expire();
    await expect(stub.getInfo("external")).rejects.toThrow("BUSINESS_NOT_FOUND");
  });
});
```

- [ ] **Step 2: Run to verify FAIL** — `npx vitest run tests/business-agent.test.ts`

- [ ] **Step 3: Implement `src/business-agent.ts`**

```typescript
import { Agent } from "agents";
import { seedBookings } from "./seed";
import { addDays, addMinutes, freeSlots, freeSlotsForDay } from "./slots";
import type { AgentActivityEvent, Booking, BusinessProfile, BusinessState, Service, Slot } from "./types";

type Source = "embedded" | "external";

export class BusinessAgent extends Agent<Env, BusinessState | null> {
  initialState: BusinessState | null = null;

  async provision(profile: BusinessProfile): Promise<BusinessState> {
    const nowIso = new Date().toISOString().slice(0, 16);
    const today = nowIso.slice(0, 10);
    const state: BusinessState = {
      profile,
      bookings: seedBookings(profile, this.name, today, 7, nowIso),
      queryCount: 0,
      createdAt: nowIso,
      expiresAt: `${addDays(today, 7)}T00:00`,
    };
    this.setState(state);
    await this.schedule(7 * 24 * 60 * 60, "expire");
    return state;
  }

  async expire(): Promise<void> {
    this.setState(null);
  }

  private live(): BusinessState {
    const s = this.state;
    if (!s || new Date().toISOString().slice(0, 16) >= s.expiresAt) throw new Error("BUSINESS_NOT_FOUND");
    return s;
  }

  private track(tool: AgentActivityEvent["tool"], source: Source, range?: { start: string; end: string }): void {
    const s = this.live();
    this.setState({ ...s, queryCount: s.queryCount + 1 });
    const evt: AgentActivityEvent = { type: "agent_activity", tool, source, range, at: new Date().toISOString() };
    this.broadcast(JSON.stringify(evt));
  }

  async getInfo(source: Source): Promise<{ profile: BusinessProfile; expiresAt: string; queryCount: number }> {
    this.track("get_business_info", source);
    const s = this.live();
    return { profile: s.profile, expiresAt: s.expiresAt, queryCount: s.queryCount };
  }

  async listServices(source: Source): Promise<Service[]> {
    this.track("list_services", source);
    return this.live().profile.services;
  }

  async checkAvailability(serviceId: string, fromDate: string, days: number, source: Source): Promise<{ slots: Slot[] }> {
    const s = this.live();
    const d = Math.min(Math.max(days || 1, 1), 7);
    this.track("check_availability", source, { start: `${fromDate}T00:00`, end: `${addDays(fromDate, d)}T00:00` });
    const nowIso = new Date().toISOString().slice(0, 16);
    return { slots: freeSlots(s.profile, s.bookings, serviceId, fromDate, d, nowIso) };
  }

  async book(serviceId: string, start: string, customerName: string, source: Source): Promise<Booking> {
    const s = this.live();
    const service = s.profile.services.find((x) => x.id === serviceId);
    if (!service) throw new Error("UNKNOWN_SERVICE");
    const nowIso = new Date().toISOString().slice(0, 16);
    const dayFree = freeSlotsForDay(s.profile, s.bookings, serviceId, start.slice(0, 10), nowIso);
    if (!dayFree.some((slot) => slot.start === start)) throw new Error("SLOT_UNAVAILABLE");
    const booking: Booking = {
      id: crypto.randomUUID(),
      serviceId,
      serviceName: service.name,
      start,
      end: addMinutes(start, service.durationMinutes),
      customerName,
      seeded: false,
    };
    this.setState({ ...s, bookings: [...s.bookings, booking].sort((a, b) => (a.start < b.start ? -1 : 1)), queryCount: s.queryCount + 1 });
    this.broadcast(JSON.stringify({
      type: "agent_activity", tool: "book_appointment", source,
      range: { start: booking.start, end: booking.end }, at: new Date().toISOString(),
    } satisfies AgentActivityEvent));
    return booking;
  }
}
```

Note the real time (`new Date()`) is used; tests use freshly provisioned businesses so slots are in the future relative to seeding. `this.name` is the slug (set by `getAgentByName`). `this.broadcast` and `this.schedule` come from the Agents SDK `Agent` base class — if signatures differ at implementation time, consult the `agents` package README and adapt while keeping this task's public method signatures unchanged.

- [ ] **Step 4: Export from `src/server.ts`** — add `export { BusinessAgent } from "./business-agent";` at the bottom.

- [ ] **Step 5: Run tests** — `npx vitest run tests/business-agent.test.ts` — Expected: PASS.

- [ ] **Step 6: Full suite + commit** — `npx vitest run && git add -A && git commit -m "feat: BusinessAgent durable object with provisioning, availability, booking"`

---

### Task 6: Shared tool layer + REST API + llms.txt + OpenAPI

**Files:**
- Create: `src/tools.ts`, `src/rest.ts`
- Modify: `src/server.ts`
- Test: `tests/rest.test.ts`

**Interfaces:**
- Consumes: `BusinessAgent` RPC methods (Task 5), `getAgentByName` from `agents`.
- Produces:
  - `src/tools.ts`:
    ```typescript
    export const TOOL_DEFS: Array<{ type: "function"; function: { name: string; description: string; parameters: object } }>;
    // names: get_business_info | list_services | check_availability | book_appointment
    export async function executeTool(env: Env, slug: string, name: string, args: Record<string, unknown>, source: "embedded" | "external"): Promise<string>; // JSON string result; throws domain errors
    export function mapDomainError(e: unknown): { status: number; error: string }; // BUSINESS_NOT_FOUND→410, UNKNOWN_SERVICE→404, SLOT_UNAVAILABLE→409, else 500
    ```
  - `src/rest.ts`: Hono sub-app `restApp` with routes (mounted under `/api` in server.ts):
    - `GET /b/:slug/info`, `GET /b/:slug/services`
    - `GET /b/:slug/availability?serviceId=&from=YYYY-MM-DD&days=N`
    - `POST /b/:slug/bookings` body `{ serviceId, start, customerName }`
    - `GET /b/:slug/openapi.json`
  - `src/rest.ts` also exports `llmsTxt(env: Env, slug: string, origin: string): Promise<string>` and server.ts wires `GET /b/:slug/llms.txt` (NOT under /api).

- [ ] **Step 1: Write failing tests**

```typescript
// tests/rest.test.ts
import { env, SELF } from "cloudflare:test";
import { getAgentByName } from "agents";
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/templates";

const SLUG = "rest-test-biz";

beforeAll(async () => {
  const stub = await getAgentByName(env.BusinessAgent, SLUG);
  await stub.provision(TEMPLATES[1].profile); // barber
});

describe("REST API", () => {
  it("GET info", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/info`);
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.profile.name).toBe("Iron & Oak Barbers");
  });

  it("GET services", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/services`);
    const body = await res.json() as any;
    expect(body.services.map((s: any) => s.id)).toContain("haircut");
  });

  it("availability → book → conflict flow", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const avRes = await SELF.fetch(`https://example.com/api/b/${SLUG}/availability?serviceId=haircut&from=${today}&days=7`);
    expect(avRes.status).toBe(200);
    const { slots } = await avRes.json() as any;
    expect(slots.length).toBeGreaterThan(0);

    const bookRes = await SELF.fetch(`https://example.com/api/b/${SLUG}/bookings`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceId: "haircut", start: slots[0].start, customerName: "Rest Tester" }),
    });
    expect(bookRes.status).toBe(201);
    const booking = await bookRes.json() as any;
    expect(booking.customerName).toBe("Rest Tester");

    const conflict = await SELF.fetch(`https://example.com/api/b/${SLUG}/bookings`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceId: "haircut", start: slots[0].start, customerName: "Late Tester" }),
    });
    expect(conflict.status).toBe(409);
  });

  it("unknown business → 410", async () => {
    const res = await SELF.fetch("https://example.com/api/b/never-provisioned/info");
    expect(res.status).toBe(410);
  });

  it("unknown service → 404", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/availability?serviceId=nope&from=2026-07-06&days=1`);
    expect(res.status).toBe(404);
  });

  it("llms.txt renders services and endpoints", async () => {
    const res = await SELF.fetch(`https://example.com/b/${SLUG}/llms.txt`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("Iron & Oak Barbers");
    expect(text).toContain(`/mcp/${SLUG}`);
    expect(text).toContain("book_appointment");
  });

  it("openapi.json is valid-ish", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/openapi.json`);
    const spec = await res.json() as any;
    expect(spec.openapi).toBe("3.1.0");
    expect(Object.keys(spec.paths)).toContain(`/api/b/${SLUG}/bookings`);
  });
});
```

- [ ] **Step 2: Run to verify FAIL**

- [ ] **Step 3: Implement `src/tools.ts`**

```typescript
import { getAgentByName } from "agents";

export const TOOL_DEFS = [
  { type: "function" as const, function: {
    name: "get_business_info",
    description: "Get the business profile: name, description, services, opening hours, expiry.",
    parameters: { type: "object", properties: {}, required: [] } } },
  { type: "function" as const, function: {
    name: "list_services",
    description: "List bookable services with id, duration in minutes, and price.",
    parameters: { type: "object", properties: {}, required: [] } } },
  { type: "function" as const, function: {
    name: "check_availability",
    description: "List free slots for a service. Times are business-local, e.g. 2026-07-03T09:00.",
    parameters: { type: "object", properties: {
      serviceId: { type: "string", description: "id from list_services" },
      from: { type: "string", description: "start date YYYY-MM-DD" },
      days: { type: "integer", description: "how many days to scan, 1-7", minimum: 1, maximum: 7 },
    }, required: ["serviceId", "from"] } } },
  { type: "function" as const, function: {
    name: "book_appointment",
    description: "Book a specific free slot. start must exactly match a slot from check_availability.",
    parameters: { type: "object", properties: {
      serviceId: { type: "string" },
      start: { type: "string", description: "slot start, e.g. 2026-07-03T09:00" },
      customerName: { type: "string" },
    }, required: ["serviceId", "start", "customerName"] } } },
];

export async function executeTool(
  env: Env, slug: string, name: string, args: Record<string, unknown>, source: "embedded" | "external",
): Promise<string> {
  const stub = await getAgentByName(env.BusinessAgent, slug);
  switch (name) {
    case "get_business_info":
      return JSON.stringify(await stub.getInfo(source));
    case "list_services":
      return JSON.stringify({ services: await stub.listServices(source) });
    case "check_availability":
      return JSON.stringify(await stub.checkAvailability(
        String(args.serviceId), String(args.from), Number(args.days ?? 3), source));
    case "book_appointment":
      return JSON.stringify(await stub.book(
        String(args.serviceId), String(args.start), String(args.customerName), source));
    default:
      throw new Error(`UNKNOWN_TOOL:${name}`);
  }
}

export function mapDomainError(e: unknown): { status: number; error: string } {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes("BUSINESS_NOT_FOUND")) return { status: 410, error: "This demo business expired. Create a new one at the homepage." };
  if (msg.includes("UNKNOWN_SERVICE")) return { status: 404, error: "Unknown service id. Call list_services first." };
  if (msg.includes("SLOT_UNAVAILABLE")) return { status: 409, error: "That slot is taken or invalid. Re-check availability." };
  return { status: 500, error: "Internal error." };
}
```

- [ ] **Step 4: Implement `src/rest.ts`**

```typescript
import { Hono } from "hono";
import { executeTool, mapDomainError } from "./tools";
import { getAgentByName } from "agents";

export const restApp = new Hono<{ Bindings: Env }>();

const run = async (c: any, tool: string, args: Record<string, unknown>, okStatus = 200) => {
  try {
    const result = await executeTool(c.env, c.req.param("slug"), tool, args, "external");
    logQuery(c, tool);
    return c.body(result, okStatus, { "Content-Type": "application/json" });
  } catch (e) {
    const { status, error } = mapDomainError(e);
    return c.json({ error }, status as 404);
  }
};

function logQuery(c: any, tool: string): void {
  const slug = c.req.param("slug");
  c.executionCtx.waitUntil(
    c.env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('agent_query', ?, ?)")
      .bind(slug, JSON.stringify({ via: "rest", tool })).run().catch(() => {}),
  );
}

restApp.get("/b/:slug/info", (c) => run(c, "get_business_info", {}));
restApp.get("/b/:slug/services", (c) => run(c, "list_services", {}));
restApp.get("/b/:slug/availability", (c) =>
  run(c, "check_availability", {
    serviceId: c.req.query("serviceId"), from: c.req.query("from"), days: Number(c.req.query("days") ?? 3),
  }));
restApp.post("/b/:slug/bookings", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  return run(c, "book_appointment", body, 201);
});

restApp.get("/b/:slug/openapi.json", (c) => {
  const slug = c.req.param("slug");
  const origin = new URL(c.req.url).origin;
  const base = `/api/b/${slug}`;
  return c.json({
    openapi: "3.1.0",
    info: { title: `Booking API — ${slug}`, version: "1.0.0", description: "All times are business-local naive ISO strings, e.g. 2026-07-03T09:00." },
    servers: [{ url: origin }],
    paths: {
      [`${base}/info`]: { get: { summary: "Business profile", responses: { "200": { description: "profile" } } } },
      [`${base}/services`]: { get: { summary: "List services", responses: { "200": { description: "services" } } } },
      [`${base}/availability`]: { get: { summary: "Free slots", parameters: [
        { name: "serviceId", in: "query", required: true, schema: { type: "string" } },
        { name: "from", in: "query", required: true, schema: { type: "string", format: "date" } },
        { name: "days", in: "query", schema: { type: "integer", minimum: 1, maximum: 7 } },
      ], responses: { "200": { description: "slots" } } } },
      [`${base}/bookings`]: { post: { summary: "Book a slot", requestBody: { required: true, content: { "application/json": {
        schema: { type: "object", required: ["serviceId", "start", "customerName"], properties: {
          serviceId: { type: "string" }, start: { type: "string", example: "2026-07-03T09:00" }, customerName: { type: "string" },
        } } } } }, responses: { "201": { description: "booking confirmed" }, "409": { description: "slot taken" } } } },
    },
  });
});

export async function llmsTxt(env: Env, slug: string, origin: string): Promise<string> {
  const stub = await getAgentByName(env.BusinessAgent, slug);
  const info = await stub.getInfo("external");
  const services = info.profile.services
    .map((s) => `- ${s.name} (id: ${s.id}) — ${s.durationMinutes} min — ${s.price}`).join("\n");
  const hours = Object.entries(info.profile.hours)
    .map(([d, h]) => `- ${d}: ${h ? `${h.open}-${h.close}` : "closed"}`).join("\n");
  return `# ${info.profile.name}

> ${info.profile.description}

This business accepts bookings from AI agents. All times are business-local, format YYYY-MM-DDTHH:MM.

## Services
${services}

## Opening hours
${hours}

## How to book (for agents)
- MCP server (Streamable HTTP): ${origin}/mcp/${slug}
  Tools: get_business_info, list_services, check_availability, book_appointment
- REST API: ${origin}/api/b/${slug} — OpenAPI spec at ${origin}/api/b/${slug}/openapi.json
  GET /availability?serviceId=&from=YYYY-MM-DD&days=3 then POST /bookings {serviceId, start, customerName}

Demo business — expires ${info.expiresAt}. Powered by Simple Agents (${origin}).
`;
}
```

- [ ] **Step 5: Wire into `src/server.ts`**

```typescript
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
```

The `events` D1 table doesn't exist yet (Task 9 migration); `logQuery` swallows the error, so tests pass. Replace the placeholder migration now to unblock: overwrite `migrations/0000_placeholder.sql` with:

```sql
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT,
  meta TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

- [ ] **Step 6: Run tests** — `npx vitest run tests/rest.test.ts` then full suite — Expected: PASS.

- [ ] **Step 7: Commit** — `git add -A && git commit -m "feat: shared tool layer, REST API, llms.txt, OpenAPI"`

---

### Task 7: MCP server per business

**Files:**
- Create: `src/business-mcp.ts`
- Modify: `src/server.ts` (MCP routing before Hono; also add `routeAgentRequest`)
- Test: `tests/mcp.test.ts`

**Interfaces:**
- Consumes: `executeTool`, `mapDomainError` (Task 6); `McpAgent` from `agents/mcp`; `McpServer` from `@modelcontextprotocol/sdk/server/mcp.js`.
- Produces: `POST /mcp/:slug` speaking MCP Streamable HTTP. `BusinessMcp` class exported from server.ts. `ctx.props = { slug }` is set by the router; MCP session DOs are ephemeral — all state stays in `BusinessAgent`.

- [ ] **Step 1: Write failing test**

```typescript
// tests/mcp.test.ts
import { env, SELF } from "cloudflare:test";
import { getAgentByName } from "agents";
import { beforeAll, describe, expect, it } from "vitest";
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
```

- [ ] **Step 2: Run to verify FAIL**

- [ ] **Step 3: Implement `src/business-mcp.ts`**

```typescript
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
        return { content: [{ type: "text" as const, text: await executeTool(this.env, this.props.slug, name, args, "external") }] };
      } catch (e) {
        return { content: [{ type: "text" as const, text: mapDomainError(e).error }], isError: true };
      }
    };

    this.server.tool("get_business_info",
      "Get the business profile: name, description, services, opening hours.", {}, call("get_business_info"));
    this.server.tool("list_services",
      "List bookable services with id, duration in minutes, and price.", {}, call("list_services"));
    this.server.tool("check_availability",
      "List free slots for a service. All times are business-local, format YYYY-MM-DDTHH:MM.", {
        serviceId: z.string().describe("id from list_services"),
        from: z.string().describe("start date YYYY-MM-DD"),
        days: z.number().int().min(1).max(7).optional().describe("days to scan, default 3"),
      }, call("check_availability"));
    this.server.tool("book_appointment",
      "Book a free slot. start must exactly match a slot returned by check_availability.", {
        serviceId: z.string(),
        start: z.string().describe("slot start, e.g. 2026-07-03T09:00"),
        customerName: z.string(),
      }, call("book_appointment"));
  }
}
```

If the installed `@modelcontextprotocol/sdk` deprecates `server.tool(...)` in favor of `server.registerTool(...)`, use the current API with the same names/descriptions/schemas.

- [ ] **Step 4: Route in `src/server.ts`** — replace the default export with:

```typescript
import { routeAgentRequest } from "agents";
import { BusinessMcp } from "./business-mcp";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    const mcpMatch = url.pathname.match(/^\/mcp\/([a-z0-9-]+)$/);
    if (mcpMatch) {
      const slug = mcpMatch[1];
      // Props are delivered to the McpAgent instance via ctx.props.
      (ctx as ExecutionContext & { props: { slug: string } }).props = { slug };
      ctx.waitUntil(
        env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('agent_query', ?, ?)")
          .bind(slug, JSON.stringify({ via: "mcp" })).run().catch(() => {}),
      );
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
```

- [ ] **Step 5: Run tests** — `npx vitest run tests/mcp.test.ts` — Expected: PASS. If session handling responds 400/404, debug against the `agents` package docs (`McpAgent.serve` transport negotiation) — the test's header set (`Accept: application/json, text/event-stream`) is required by the spec.

- [ ] **Step 6: Full suite + commit** — `npx vitest run && git add -A && git commit -m "feat: per-business MCP server via McpAgent with slug props routing"`

---

### Task 8: OpenRouter LLM client

**Files:**
- Create: `src/llm.ts`
- Test: `tests/llm.test.ts`

**Interfaces:**
- Produces:

```typescript
export type LlmFeature = "extraction" | "wizard" | "agent";
export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}
export function modelFor(env: Env, feature: LlmFeature): string;
export async function chatCompletion(env: Env, feature: LlmFeature, body: {
  messages: LlmMessage[];
  tools?: unknown[];
  tool_choice?: unknown;
  response_format?: unknown;
  max_tokens?: number;
}): Promise<LlmMessage>; // returns choices[0].message; throws Error(`OPENROUTER_${status}`) on failure
```

- [ ] **Step 1: Write failing tests**

```typescript
// tests/llm.test.ts
import { env, fetchMock } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { chatCompletion, modelFor } from "../src/llm";

beforeAll(() => { fetchMock.activate(); fetchMock.disableNetConnect(); });
afterEach(() => { fetchMock.assertNoPendingInterceptors(); });

describe("llm client", () => {
  it("modelFor prefers env vars and falls back to defaults", () => {
    expect(modelFor({ ...env, MODEL_AGENT: "test/model-x" } as Env, "agent")).toBe("test/model-x");
    expect(modelFor({ ...env, MODEL_EXTRACTION: "" } as Env, "extraction")).toBeTruthy();
  });

  it("posts to OpenRouter and returns choices[0].message", async () => {
    fetchMock.get("https://openrouter.ai")
      .intercept({ path: "/api/v1/chat/completions", method: "POST" })
      .reply(200, JSON.stringify({ choices: [{ message: { role: "assistant", content: "hello" } }] }),
        { headers: { "Content-Type": "application/json" } });
    const msg = await chatCompletion({ ...env, OPENROUTER_API_KEY: "sk-test" } as Env, "agent",
      { messages: [{ role: "user", content: "hi" }] });
    expect(msg.content).toBe("hello");
  });

  it("throws on non-200", async () => {
    fetchMock.get("https://openrouter.ai")
      .intercept({ path: "/api/v1/chat/completions", method: "POST" })
      .reply(429, "rate limited");
    await expect(chatCompletion({ ...env, OPENROUTER_API_KEY: "sk-test" } as Env, "agent",
      { messages: [{ role: "user", content: "hi" }] })).rejects.toThrow("OPENROUTER_429");
  });
});
```

- [ ] **Step 2: Run to verify FAIL**, then **Step 3: Implement `src/llm.ts`**

```typescript
export type LlmFeature = "extraction" | "wizard" | "agent";

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}

const DEFAULTS: Record<LlmFeature, string> = {
  extraction: "google/gemini-2.5-flash",
  wizard: "google/gemini-2.5-flash",
  agent: "anthropic/claude-sonnet-4.6",
};

export function modelFor(env: Env, feature: LlmFeature): string {
  const key = `MODEL_${feature.toUpperCase()}` as "MODEL_EXTRACTION" | "MODEL_WIZARD" | "MODEL_AGENT";
  return (env[key] as string) || DEFAULTS[feature];
}

export async function chatCompletion(
  env: Env,
  feature: LlmFeature,
  body: { messages: LlmMessage[]; tools?: unknown[]; tool_choice?: unknown; response_format?: unknown; max_tokens?: number },
): Promise<LlmMessage> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "X-Title": "Simple Agents",
    },
    body: JSON.stringify({ model: modelFor(env, feature), max_tokens: 1000, ...body }),
  });
  if (!res.ok) throw new Error(`OPENROUTER_${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices: Array<{ message: LlmMessage }> };
  return data.choices[0].message;
}
```

Add `OPENROUTER_API_KEY` to Env: it's a secret, so add to `.dev.vars` locally; for types add `"vars"` won't cover it — after adding a line `OPENROUTER_API_KEY=test` to a new `.dev.vars` file, rerun `npx wrangler types` so Env includes it.

- [ ] **Step 4: Run tests** — `npx vitest run tests/llm.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: OpenRouter client with per-feature model config"`

---

### Task 9: Profile schema, D1 migration, template + provision wizard endpoints

**Files:**
- Create: `src/profile-schema.ts`, `src/wizard.ts`, `migrations/0001_init.sql` (replaces placeholder content; keep events table)
- Modify: `src/server.ts` (mount wizard)
- Test: `tests/wizard.test.ts`

**Interfaces:**
- Consumes: `TEMPLATES`/`templateById` (Task 4), `BusinessAgent.provision` (Task 5), types.
- Produces:
  - `src/profile-schema.ts`: `export const profileSchema: z.ZodType<BusinessProfile>` — name 2..80 chars; description ≤500; 1..20 services (id kebab-case, duration 15..480 multiple of 5, price 1..40 chars); hours: all 7 weekday keys present, each `null` or `{open,close}` matching `/^\d{2}:\d{2}$/` with open < close.
  - `src/wizard.ts`: Hono sub-app `wizardApp` (mounted under `/api`):
    - `POST /wizard/template` body `{ templateId }` → provisions → `201 { slug }`
    - `POST /wizard/provision` body `{ profile, turnstileToken? }` → validates profile (Zod), verifies Turnstile iff `env.TURNSTILE_SECRET` set → `201 { slug }`
    - exports `provisionBusiness(env: Env, profile: BusinessProfile, template: string | null): Promise<string>` (returns slug; inserts into D1 `businesses`, logs `business_created` event)
  - D1 tables: `events` (from Task 6), `businesses(slug PK, name, template, created_at, expires_at)`, `waitlist(email PK, source, created_at)`.

- [ ] **Step 1: Write the migration** — `migrations/0001_init.sql`:

```sql
CREATE TABLE IF NOT EXISTS businesses (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  template TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS waitlist (
  email TEXT PRIMARY KEY,
  source TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

(Keep `migrations/0000_placeholder.sql` with the `events` table as written in Task 6.)

- [ ] **Step 2: Write failing tests**

```typescript
// tests/wizard.test.ts
import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { profileSchema } from "../src/profile-schema";
import { TEMPLATES } from "../src/templates";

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
    expect(slug).toMatch(/^iron-oak-barbers-[a-z0-9]{4}$/);

    const info = await SELF.fetch(`https://example.com/api/b/${slug}/info`);
    expect(info.status).toBe(200);

    const row = await env.DB.prepare("SELECT * FROM businesses WHERE slug = ?").bind(slug).first();
    expect(row?.template).toBe("barber");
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
```

- [ ] **Step 3: Run to verify FAIL**, then **Step 4: Implement**

`src/profile-schema.ts`:

```typescript
import { z } from "zod";
import type { BusinessProfile } from "./types";

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const dayHours = z.object({ open: hhmm, close: hhmm })
  .refine((h) => h.open < h.close, "open must be before close")
  .nullable();

export const profileSchema: z.ZodType<BusinessProfile> = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(500),
  services: z.array(z.object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name: z.string().min(2).max(80),
    durationMinutes: z.number().int().min(15).max(480).multipleOf(5),
    price: z.string().min(1).max(40),
    description: z.string().max(300).optional(),
  })).min(1).max(20),
  hours: z.object({
    mon: dayHours, tue: dayHours, wed: dayHours, thu: dayHours, fri: dayHours, sat: dayHours, sun: dayHours,
  }),
});
```

`src/wizard.ts`:

```typescript
import { Hono } from "hono";
import { getAgentByName } from "agents";
import { profileSchema } from "./profile-schema";
import { templateById } from "./templates";
import type { BusinessProfile } from "./types";

export const wizardApp = new Hono<{ Bindings: Env }>();

function slugify(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40) || "business";
}

export async function provisionBusiness(env: Env, profile: BusinessProfile, template: string | null): Promise<string> {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 4);
  const slug = `${slugify(profile.name)}-${suffix}`;
  const stub = await getAgentByName(env.BusinessAgent, slug);
  const state = await stub.provision(profile);
  await env.DB.prepare("INSERT INTO businesses (slug, name, template, expires_at) VALUES (?, ?, ?, ?)")
    .bind(slug, profile.name, template, state.expiresAt).run();
  await env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES ('business_created', ?, ?)")
    .bind(slug, JSON.stringify({ template })).run().catch(() => {});
  return slug;
}

async function verifyTurnstile(env: Env, token: string | undefined, ip: string | undefined): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) return true; // not configured → skip (local dev)
  if (!token) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
  });
  const data = (await res.json()) as { success: boolean };
  return data.success;
}

wizardApp.post("/wizard/template", async (c) => {
  const { templateId } = await c.req.json().catch(() => ({}));
  const template = templateById(String(templateId ?? ""));
  if (!template) return c.json({ error: "Unknown template" }, 404);
  const slug = await provisionBusiness(c.env, template.profile, template.id);
  return c.json({ slug }, 201);
});

wizardApp.post("/wizard/provision", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!(await verifyTurnstile(c.env, body.turnstileToken, c.req.header("CF-Connecting-IP")))) {
    return c.json({ error: "Verification failed. Please retry." }, 403);
  }
  const parsed = profileSchema.safeParse(body.profile);
  if (!parsed.success) return c.json({ error: "Invalid profile", details: parsed.error.flatten() }, 422);
  const slug = await provisionBusiness(c.env, parsed.data, null);
  return c.json({ slug }, 201);
});
```

Mount in `src/server.ts`: `import { wizardApp } from "./wizard";` then `app.route("/api", wizardApp);`

Add `TURNSTILE_SECRET` (commented) to `.dev.vars`, rerun `npx wrangler types` so it's an optional Env member. If `wrangler types` doesn't emit optional secrets from comments, add both secrets to `.dev.vars` with empty values.

- [ ] **Step 5: Run tests** — `npx vitest run tests/wizard.test.ts` then full suite — Expected: PASS.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat: profile schema, D1 schema, template + provision wizard endpoints"`

---

### Task 10: PDF extraction + chat wizard endpoints

**Files:**
- Modify: `src/wizard.ts`
- Test: extend `tests/wizard.test.ts`

**Interfaces:**
- Consumes: `chatCompletion` (Task 8), `profileSchema` (Task 9), `unpdf`.
- Produces (both mounted under `/api`):
  - `POST /wizard/pdf` — multipart form, field `file` (PDF, ≤5 MB) → `200 { profile }` (draft — NOT provisioned; client reviews then calls `/wizard/provision`). 422 if extraction fails validation.
  - `POST /wizard/chat` — body `{ messages: Array<{ role: "user" | "assistant"; content: string }> }` (≤16 messages, each ≤2000 chars) → `200 { message: string }` (next question) **or** `200 { profile }` (when the model calls the `finalize_profile` tool).

- [ ] **Step 1: Write failing tests** (append to `tests/wizard.test.ts`)

```typescript
import { fetchMock } from "cloudflare:test";
import { beforeAll } from "vitest";

// PDF extraction: mock OpenRouter to return a valid profile JSON
describe("wizard pdf + chat", () => {
  beforeAll(() => { fetchMock.activate(); fetchMock.disableNetConnect(); });

  it("POST /api/wizard/chat returns a follow-up question when model replies with text", async () => {
    fetchMock.get("https://openrouter.ai")
      .intercept({ path: "/api/v1/chat/completions", method: "POST" })
      .reply(200, JSON.stringify({ choices: [{ message: { role: "assistant", content: "What services do you offer?" } }] }),
        { headers: { "Content-Type": "application/json" } });
    const res = await SELF.fetch("https://example.com/api/wizard/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "I run a nail studio" }] }),
    });
    expect(res.status).toBe(200);
    expect((await res.json() as any).message).toContain("services");
  });

  it("POST /api/wizard/chat returns a profile when model calls finalize_profile", async () => {
    const profile = TEMPLATES[2].profile;
    fetchMock.get("https://openrouter.ai")
      .intercept({ path: "/api/v1/chat/completions", method: "POST" })
      .reply(200, JSON.stringify({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
        { id: "t1", type: "function", function: { name: "finalize_profile", arguments: JSON.stringify({ profile }) } },
      ] } }] }), { headers: { "Content-Type": "application/json" } });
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
});
```

(PDF endpoint test: generating a real PDF in-test is disproportionate — cover `extractPdfText` failure path by POSTing a non-PDF file and expecting 422, and rely on the mocked-LLM chat tests for the structuring logic. Add:)

```typescript
  it("POST /api/wizard/pdf rejects a non-pdf upload", async () => {
    const form = new FormData();
    form.set("file", new File(["not a pdf"], "menu.txt", { type: "text/plain" }));
    const res = await SELF.fetch("https://example.com/api/wizard/pdf", { method: "POST", body: form });
    expect(res.status).toBe(422);
  });
```

- [ ] **Step 2: Run to verify FAIL**, then **Step 3: Implement** (append to `src/wizard.ts`)

```typescript
import { extractText, getDocumentProxy } from "unpdf";
import { chatCompletion } from "./llm";

const PROFILE_JSON_SPEC = `Return a JSON object with exactly this shape:
{
  "name": string, "description": string (1-2 sentences),
  "services": [{ "id": kebab-case string, "name": string, "durationMinutes": integer (multiple of 5, 15-480), "price": string like "$25" }],
  "hours": { "mon"|"tue"|"wed"|"thu"|"fri"|"sat"|"sun": null or {"open":"HH:MM","close":"HH:MM"} } (all 7 keys required)
}
If the source doesn't specify hours, use sensible defaults for the business type. If durations are missing, estimate typical durations.`;

wizardApp.post("/wizard/pdf", async (c) => {
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size > 5 * 1024 * 1024) {
    return c.json({ error: "Please upload a PDF up to 5 MB." }, 422);
  }
  let text: string;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const extracted = await extractText(pdf, { mergePages: true });
    text = extracted.text.slice(0, 20_000);
    if (text.trim().length < 30) throw new Error("empty");
  } catch {
    return c.json({ error: "Couldn't read that PDF. Try the chat instead — describe your business in a sentence." }, 422);
  }
  const msg = await chatCompletion(c.env, "extraction", {
    messages: [
      { role: "system", content: `You turn a business's pricing document into a structured profile. ${PROFILE_JSON_SPEC}` },
      { role: "user", content: `Document text:\n\n${text}` },
    ],
    response_format: { type: "json_object" },
    max_tokens: 2000,
  });
  const parsed = profileSchema.safeParse(JSON.parse(msg.content ?? "{}"));
  if (!parsed.success) {
    return c.json({ error: "Couldn't extract a valid service list from that PDF. Try the chat path instead." }, 422);
  }
  return c.json({ profile: parsed.data });
});

const chatBody = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) })).min(1).max(16),
});

wizardApp.post("/wizard/chat", async (c) => {
  const parsed = chatBody.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Invalid request" }, 422);
  const msg = await chatCompletion(c.env, "wizard", {
    messages: [
      { role: "system", content: `You help a small business owner describe their business so it can accept bookings from AI agents. Ask ONE short question at a time (services offered, prices, typical durations, opening hours). After at most 4 questions, or as soon as you have enough, call finalize_profile. ${PROFILE_JSON_SPEC}` },
      ...parsed.data.messages,
    ],
    tools: [{ type: "function", function: {
      name: "finalize_profile",
      description: "Emit the completed business profile.",
      parameters: { type: "object", properties: { profile: { type: "object" } }, required: ["profile"] },
    } }],
    max_tokens: 1200,
  });
  const toolCall = msg.tool_calls?.find((t) => t.function.name === "finalize_profile");
  if (toolCall) {
    const result = profileSchema.safeParse(JSON.parse(toolCall.function.arguments).profile);
    if (result.success) return c.json({ profile: result.data });
    return c.json({ message: "I couldn't finalize that yet — could you clarify your services and their prices?" });
  }
  return c.json({ message: msg.content ?? "Could you tell me more?" });
});
```

Add `import { z } from "zod";` to wizard.ts imports if not present.

- [ ] **Step 4: Run tests** — `npx vitest run tests/wizard.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: PDF extraction and chat wizard endpoints"`

---

### Task 11: Embedded agent (SSE tool loop)

**Files:**
- Create: `src/embedded-agent.ts`
- Modify: `src/server.ts` (mount)
- Test: `tests/embedded-agent.test.ts`

**Interfaces:**
- Consumes: `chatCompletion` + `LlmMessage` (Task 8), `TOOL_DEFS`/`executeTool`/`mapDomainError` (Task 6).
- Produces: Hono sub-app `embeddedApp` with `POST /b/:slug/chat` (mounted under `/api`), body `{ messages: Array<{ role: "user" | "assistant"; content: string }> }` (≤12 messages, each ≤1000 chars). Response is SSE (`Content-Type: text/event-stream`), each event a line `data: <json>\n\n` with payloads:
  - `{ "type": "assistant", "content": string }`
  - `{ "type": "tool_call", "tool": string, "args": object }`
  - `{ "type": "tool_result", "tool": string, "ok": boolean, "summary": string }`
  - `{ "type": "error", "error": string }`
  - `{ "type": "done" }`
- Loop limit: max 6 LLM rounds per request; `max_tokens: 700` per round; tool executions use source `"embedded"`.

- [ ] **Step 1: Write failing test**

```typescript
// tests/embedded-agent.test.ts
import { env, fetchMock, SELF } from "cloudflare:test";
import { getAgentByName } from "agents";
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/templates";

const SLUG = "embedded-test-biz";

beforeAll(async () => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
  const stub = await getAgentByName(env.BusinessAgent, SLUG);
  await stub.provision(TEMPLATES[1].profile); // barber
});

function orReply(message: object) {
  fetchMock.get("https://openrouter.ai")
    .intercept({ path: "/api/v1/chat/completions", method: "POST" })
    .reply(200, JSON.stringify({ choices: [{ message }] }), { headers: { "Content-Type": "application/json" } });
}

async function readSse(res: Response): Promise<any[]> {
  const text = await res.text();
  return text.split("\n\n").filter((c) => c.startsWith("data:")).map((c) => JSON.parse(c.slice(5)));
}

describe("embedded agent", () => {
  it("runs a tool loop: check availability → book → final message", async () => {
    const stub = await getAgentByName(env.BusinessAgent, SLUG);
    const today = new Date().toISOString().slice(0, 10);
    const { slots } = await stub.checkAvailability("haircut", today, 7, "embedded");
    const target = slots[slots.length - 1];

    orReply({ role: "assistant", content: null, tool_calls: [
      { id: "c1", type: "function", function: { name: "check_availability", arguments: JSON.stringify({ serviceId: "haircut", from: today, days: 7 }) } },
    ] });
    orReply({ role: "assistant", content: null, tool_calls: [
      { id: "c2", type: "function", function: { name: "book_appointment", arguments: JSON.stringify({ serviceId: "haircut", start: target.start, customerName: "Demo Visitor" }) } },
    ] });
    orReply({ role: "assistant", content: `Booked your haircut for ${target.start}!` });

    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/chat`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "book me a haircut" }] }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = await readSse(res);
    const types = events.map((e) => e.type);
    expect(types).toContain("tool_call");
    expect(types).toContain("tool_result");
    expect(types[types.length - 1]).toBe("done");
    const finalText = events.filter((e) => e.type === "assistant").map((e) => e.content).join(" ");
    expect(finalText).toContain("Booked");

    const info = await stub.getInfo("embedded");
    // the booking landed in state
    const bookings = (await stub.checkAvailability("haircut", today, 7, "embedded")).slots;
    expect(bookings.some((s) => s.start === target.start)).toBe(false);
    expect(info.queryCount).toBeGreaterThan(0);
  });

  it("rejects over-long conversations", async () => {
    const res = await SELF.fetch(`https://example.com/api/b/${SLUG}/chat`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: Array.from({ length: 15 }, () => ({ role: "user", content: "x" })) }),
    });
    expect(res.status).toBe(422);
  });
});
```

- [ ] **Step 2: Run to verify FAIL**, then **Step 3: Implement `src/embedded-agent.ts`**

```typescript
import { Hono } from "hono";
import { z } from "zod";
import { chatCompletion, type LlmMessage } from "./llm";
import { executeTool, mapDomainError, TOOL_DEFS } from "./tools";

export const embeddedApp = new Hono<{ Bindings: Env }>();

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(1000) })).min(1).max(12),
});

embeddedApp.post("/b/:slug/chat", async (c) => {
  const slug = c.req.param("slug");
  const parsed = bodySchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Invalid request" }, 422);

  const today = new Date().toISOString().slice(0, 10);
  const messages: LlmMessage[] = [
    { role: "system", content:
      `You are a visitor's personal AI assistant demonstrating agent-to-business booking. Today is ${today}. ` +
      `You are connected to one business via tools. Use list_services/check_availability to find real free slots, ` +
      `then book with book_appointment using customerName "Demo Visitor" unless the user gives a name. ` +
      `Be brief and concrete. When you book, confirm the exact date, time and price.` },
    ...parsed.data.messages,
  ];

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const emit = (obj: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
      try {
        for (let round = 0; round < 6; round++) {
          const msg = await chatCompletion(c.env, "agent", { messages, tools: TOOL_DEFS, max_tokens: 700 });
          if (msg.tool_calls?.length) {
            messages.push(msg);
            for (const call of msg.tool_calls) {
              const args = JSON.parse(call.function.arguments || "{}");
              emit({ type: "tool_call", tool: call.function.name, args });
              let result: string;
              let ok = true;
              try {
                result = await executeTool(c.env, slug, call.function.name, args, "embedded");
              } catch (e) {
                ok = false;
                result = JSON.stringify({ error: mapDomainError(e).error });
              }
              emit({ type: "tool_result", tool: call.function.name, ok, summary: result.slice(0, 400) });
              messages.push({ role: "tool", content: result, tool_call_id: call.id });
            }
            continue;
          }
          if (msg.content) emit({ type: "assistant", content: msg.content });
          break;
        }
      } catch (e) {
        emit({ type: "error", error: "The demo agent hit a snag. Try again in a moment." });
        console.error("embedded agent error", e);
      } finally {
        emit({ type: "done" });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
});
```

Mount in `src/server.ts`: `import { embeddedApp } from "./embedded-agent";` then `app.route("/api", embeddedApp);`

- [ ] **Step 4: Run tests** — `npx vitest run tests/embedded-agent.test.ts` then full suite — Expected: PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: embedded agent SSE tool loop"`

---

### Task 12: Waitlist + stats

**Files:**
- Create: `src/waitlist.ts`
- Modify: `src/server.ts` (mount)
- Test: `tests/waitlist.test.ts`

**Interfaces:**
- Produces: Hono sub-app `waitlistApp` (mounted under `/api`):
  - `POST /waitlist` body `{ email, source? }` → 201 `{ ok: true }` (idempotent — duplicate email still 201); 422 invalid email.
  - `GET /stats` → `{ agentQueries: number, businessesCreated: number }` (counts from `events`/`businesses` tables).

- [ ] **Step 1: Write failing tests**

```typescript
// tests/waitlist.test.ts
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("waitlist + stats", () => {
  it("accepts an email, idempotently", async () => {
    for (let i = 0; i < 2; i++) {
      const res = await SELF.fetch("https://example.com/api/waitlist", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "owner@example.com", source: "landing" }),
      });
      expect(res.status).toBe(201);
    }
  });
  it("rejects invalid email", async () => {
    const res = await SELF.fetch("https://example.com/api/waitlist", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email" }),
    });
    expect(res.status).toBe(422);
  });
  it("stats returns counters", async () => {
    const res = await SELF.fetch("https://example.com/api/stats");
    const body = await res.json() as any;
    expect(typeof body.agentQueries).toBe("number");
    expect(typeof body.businessesCreated).toBe("number");
  });
});
```

- [ ] **Step 2: Run to verify FAIL**, then **Step 3: Implement `src/waitlist.ts`**

```typescript
import { Hono } from "hono";
import { z } from "zod";

export const waitlistApp = new Hono<{ Bindings: Env }>();

waitlistApp.post("/waitlist", async (c) => {
  const parsed = z.object({ email: z.string().email().max(200), source: z.string().max(40).optional() })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Please enter a valid email." }, 422);
  await c.env.DB.prepare("INSERT INTO waitlist (email, source) VALUES (?, ?) ON CONFLICT(email) DO NOTHING")
    .bind(parsed.data.email, parsed.data.source ?? null).run();
  return c.json({ ok: true }, 201);
});

waitlistApp.get("/stats", async (c) => {
  const queries = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE name = 'agent_query'").first<{ n: number }>();
  const businesses = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM businesses").first<{ n: number }>();
  return c.json({ agentQueries: queries?.n ?? 0, businessesCreated: businesses?.n ?? 0 });
});
```

Mount in server.ts: `app.route("/api", waitlistApp);`

- [ ] **Step 4: Run tests + full suite** — Expected: PASS. **Step 5: Commit** — `git add -A && git commit -m "feat: waitlist and stats endpoints"`

---

### Task 13: UI scaffold + landing page

**Files:**
- Create: `vite.config.ts`, `ui/index.html`, `ui/src/main.tsx`, `ui/src/App.tsx`, `ui/src/index.css`, `ui/src/lib/api.ts`, `ui/src/pages/Landing.tsx`, placeholder `ui/src/pages/Wizard.tsx` + `ui/src/pages/Business.tsx`
- Modify: `package.json` (deps), `tsconfig.json` (include ui)

**Interfaces:**
- Consumes: `GET /api/stats`, `POST /api/waitlist`; `TEMPLATES` (imported from `../../../src/templates` for the template grid preview — worker `src/` is plain TS, importable by Vite).
- Produces: SPA at `/` (landing), routes `/demo` and `/b/:slug` rendering placeholder pages (filled in Tasks 14-16). `npm run build` outputs `dist/client`. `ui/src/lib/api.ts` exports `api<T>(path, init?): Promise<T>` and `readSse(res: Response, onEvent: (e: any) => void): Promise<void>`.

- [ ] **Step 1: Install UI deps**

```bash
npm i react react-dom react-router-dom @fullcalendar/core @fullcalendar/react @fullcalendar/timegrid agents
npm i -D vite @vitejs/plugin-react tailwindcss @tailwindcss/vite @types/react @types/react-dom
```

- [ ] **Step 2: `vite.config.ts`**

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: "ui",
  plugins: [react(), tailwindcss()],
  build: { outDir: "../dist/client", emptyOutDir: true },
  server: { proxy: { "/api": "http://localhost:8787", "/mcp": "http://localhost:8787", "/agents": "http://localhost:8787" } },
});
```

- [ ] **Step 3: Shell files**

```html
<!-- ui/index.html -->
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Simple Agents — Can AI agents book your business?</title>
</head>
<body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>
</html>
```

```css
/* ui/src/index.css */
@import "tailwindcss";
```

```tsx
// ui/src/main.tsx
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>,
);
```

```tsx
// ui/src/App.tsx
import { Route, Routes } from "react-router-dom";
import Landing from "./pages/Landing";
import Wizard from "./pages/Wizard";
import Business from "./pages/Business";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/demo" element={<Wizard />} />
      <Route path="/b/:slug" element={<Business />} />
    </Routes>
  );
}
```

```typescript
// ui/src/lib/api.ts
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...init });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` })) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function readSse(res: Response, onEvent: (e: unknown) => void): Promise<void> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop()!;
    for (const chunk of chunks) {
      if (chunk.startsWith("data:")) onEvent(JSON.parse(chunk.slice(5)));
    }
  }
}
```

Placeholder pages (replaced later): `ui/src/pages/Wizard.tsx` and `ui/src/pages/Business.tsx` each `export default function X() { return <div className="p-8">Coming in the next task.</div> }`.

- [ ] **Step 4: Implement `ui/src/pages/Landing.tsx`**

Copy requirements (agent-FOMO positioning — headline and evidence are load-bearing, keep them exactly):

```tsx
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { TEMPLATES } from "../../../src/templates";
import { api } from "../lib/api";

const EVIDENCE = [
  { title: "Google AI Mode books appointments", body: "Google's AI Mode already books beauty appointments and event tickets through partners like Booksy and Vagaro.", href: "https://techcrunch.com/2025/11/04/googles-ai-mode-gets-new-agentic-capabilities-to-help-book-event-tickets-and-beauty-appointments/" },
  { title: "ChatGPT acts on the web", body: "ChatGPT agent browses, fills forms, and completes bookings on real websites on users' behalf.", href: "https://openai.com/index/introducing-chatgpt-agent/" },
  { title: "Personal agents are going mainstream", body: "OpenAI's Operator books restaurants and orders groceries. Anthropic's Claude connects to businesses over MCP.", href: "https://venturebeat.com/ai/meet-openais-operator-an-ai-agent-that-uses-the-web-to-book-you-dinner-reservations-order-tickets-compile-grocery-lists-and-more" },
];

export default function Landing() {
  const [stats, setStats] = useState<{ agentQueries: number; businessesCreated: number } | null>(null);
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { api<typeof stats>("/api/stats").then(setStats).catch(() => {}); }, []);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api("/api/waitlist", { method: "POST", body: JSON.stringify({ email, source: "landing" }) });
      setJoined(true);
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <section className="mx-auto max-w-4xl px-6 pt-24 pb-16 text-center">
        <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-emerald-400">Simple Agents</p>
        <h1 className="text-4xl font-bold leading-tight sm:text-6xl">
          AI agents are already booking appointments.<br />
          <span className="text-emerald-400">Can they book yours?</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-300">
          Millions of people are starting to send AI assistants to find and book local services.
          If an agent can't read your services or see your calendar, you're invisible to it.
          See what it takes to fix that — free, 2 minutes, no signup.
        </p>
        <Link to="/demo" className="mt-8 inline-block rounded-xl bg-emerald-500 px-8 py-4 text-lg font-semibold text-slate-950 hover:bg-emerald-400">
          Test it on your business →
        </Link>
        {stats && stats.agentQueries > 0 && (
          <p className="mt-6 text-sm text-slate-400">
            {stats.agentQueries.toLocaleString()} agent queries served across {stats.businessesCreated.toLocaleString()} demo businesses
          </p>
        )}
      </section>

      <section className="mx-auto max-w-5xl px-6 py-12">
        <h2 className="text-center text-sm font-semibold uppercase tracking-widest text-slate-400">This is already happening</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {EVIDENCE.map((e) => (
            <a key={e.title} href={e.href} target="_blank" rel="noreferrer"
               className="rounded-xl border border-slate-800 bg-slate-900 p-5 hover:border-emerald-500/50">
              <h3 className="font-semibold">{e.title}</h3>
              <p className="mt-2 text-sm text-slate-400">{e.body}</p>
            </a>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-6 py-12">
        <h2 className="text-center text-2xl font-bold">How the demo works</h2>
        <ol className="mt-8 grid gap-6 sm:grid-cols-3">
          {[
            ["1. Describe your business", "Pick a template, upload a price list PDF, or answer a few questions in chat."],
            ["2. We make it agent-readable", "You instantly get a live MCP server, REST API, and llms.txt for your business — plus a calendar with your hours and some sample bookings."],
            ["3. Watch an agent book you", "An AI assistant checks your real availability and books a free slot in front of your eyes. Then try it with your own ChatGPT or Claude."],
          ].map(([t, b]) => (
            <li key={t} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <h3 className="font-semibold text-emerald-400">{t}</h3>
              <p className="mt-2 text-sm text-slate-400">{b}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-12">
        <h2 className="text-center text-2xl font-bold">Works for businesses like yours</h2>
        <div className="mt-8 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {TEMPLATES.map((t) => (
            <Link key={t.id} to={`/demo?template=${t.id}`}
                  className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-center hover:border-emerald-500/50">
              <div className="text-3xl">{t.emoji}</div>
              <div className="mt-2 text-xs text-slate-300">{t.label}</div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-xl px-6 py-16 text-center">
        <h2 className="text-2xl font-bold">Want this for your real business?</h2>
        <p className="mt-2 text-slate-400">Join the waitlist — we'll onboard early businesses personally.</p>
        {joined ? (
          <p className="mt-6 rounded-xl bg-emerald-500/10 p-4 text-emerald-400">You're on the list. We'll be in touch.</p>
        ) : (
          <form onSubmit={join} className="mt-6 flex gap-2">
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                   placeholder="you@yourbusiness.com"
                   className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder:text-slate-500" />
            <button className="rounded-xl bg-emerald-500 px-6 py-3 font-semibold text-slate-950 hover:bg-emerald-400">Join</button>
          </form>
        )}
        {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      </section>

      <footer className="border-t border-slate-800 py-8 text-center text-sm text-slate-500">
        Simple Agents — the agent-ready layer for local businesses. Demo businesses expire after 7 days.
      </footer>
    </main>
  );
}
```

- [ ] **Step 5: Build + smoke test**

```bash
npm run build          # Expected: vite build succeeds, dist/client populated
npx vitest run         # Expected: worker suite still green
npx wrangler dev       # then: curl -s http://localhost:8787/ | grep -q "Simple Agents" && echo OK
```

Note: `ui/**` imports `src/templates.ts` — if TS complains about `worker-configuration.d.ts` types leaking into the UI build, add a separate `ui/tsconfig.json` with `"types": []` — Vite only type-checks loosely, build errors are what matter.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat: UI scaffold and agent-FOMO landing page"`

---

### Task 14: Wizard UI

**Files:**
- Replace: `ui/src/pages/Wizard.tsx`
- Create: `ui/src/components/ProfileReview.tsx`

**Interfaces:**
- Consumes: `POST /api/wizard/template` → `{ slug }`; `POST /api/wizard/pdf` (FormData) → `{ profile }`; `POST /api/wizard/chat` → `{ message } | { profile }`; `POST /api/wizard/provision` → `{ slug }`; `TEMPLATES`; `BusinessProfile` type from `../../../src/types`; `api` helper. URL param `?template=<id>` preselects and immediately provisions a template.
- Produces: on success navigates to `/b/<slug>` (`useNavigate`). `ProfileReview` props: `{ profile: BusinessProfile; onConfirm: (p: BusinessProfile) => void; busy: boolean }` — renders editable name/description/services table (name, duration, price; row delete) and hours summary, then a confirm button labeled **"Create my agent-ready business"** with the copy: *"We'll add your business hours and some sample bookings so you can watch an agent hunt for a free slot."*

- [ ] **Step 1: Implement `ui/src/components/ProfileReview.tsx`**

```tsx
import { useState } from "react";
import type { BusinessProfile } from "../../../src/types";

export default function ProfileReview({ profile: initial, onConfirm, busy }:
  { profile: BusinessProfile; onConfirm: (p: BusinessProfile) => void; busy: boolean }) {
  const [profile, setProfile] = useState(initial);
  const setService = (i: number, patch: Partial<BusinessProfile["services"][0]>) =>
    setProfile((p) => ({ ...p, services: p.services.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
      <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })}
             className="w-full bg-transparent text-xl font-bold" />
      <textarea value={profile.description} onChange={(e) => setProfile({ ...profile, description: e.target.value })}
                className="mt-2 w-full rounded bg-slate-800 p-2 text-sm text-slate-300" rows={2} />
      <table className="mt-4 w-full text-sm">
        <thead><tr className="text-left text-slate-500"><th>Service</th><th>Minutes</th><th>Price</th><th /></tr></thead>
        <tbody>
          {profile.services.map((s, i) => (
            <tr key={s.id}>
              <td><input value={s.name} onChange={(e) => setService(i, { name: e.target.value })} className="w-full bg-transparent py-1" /></td>
              <td><input type="number" value={s.durationMinutes} onChange={(e) => setService(i, { durationMinutes: Number(e.target.value) })} className="w-20 bg-transparent py-1" /></td>
              <td><input value={s.price} onChange={(e) => setService(i, { price: e.target.value })} className="w-24 bg-transparent py-1" /></td>
              <td>{profile.services.length > 1 && (
                <button onClick={() => setProfile((p) => ({ ...p, services: p.services.filter((_, j) => j !== i) }))}
                        className="text-slate-500 hover:text-red-400">✕</button>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-500">
        Hours: {Object.entries(profile.hours).map(([d, h]) => `${d} ${h ? `${h.open}-${h.close}` : "closed"}`).join(" · ")}
      </p>
      <p className="mt-4 text-sm text-emerald-400">
        We'll add your business hours and some sample bookings so you can watch an agent hunt for a free slot.
      </p>
      <button disabled={busy} onClick={() => onConfirm(profile)}
              className="mt-4 w-full rounded-xl bg-emerald-500 py-3 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50">
        {busy ? "Provisioning…" : "Create my agent-ready business"}
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Implement `ui/src/pages/Wizard.tsx`**

```tsx
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { TEMPLATES } from "../../../src/templates";
import type { BusinessProfile } from "../../../src/types";
import { api } from "../lib/api";
import ProfileReview from "../components/ProfileReview";

type Path = "pick" | "pdf" | "chat" | "review";
type ChatMsg = { role: "user" | "assistant"; content: string };

export default function Wizard() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [path, setPath] = useState<Path>("pick");
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chat, setChat] = useState<ChatMsg[]>([{ role: "assistant", content: "Tell me about your business — what do you do?" }]);
  const [chatInput, setChatInput] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const provisionTemplate = async (templateId: string) => {
    setBusy(true); setError("");
    try {
      const { slug } = await api<{ slug: string }>("/api/wizard/template", { method: "POST", body: JSON.stringify({ templateId }) });
      nav(`/b/${slug}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  useEffect(() => {
    const t = params.get("template");
    if (t) void provisionTemplate(t);
  }, []);

  const uploadPdf = async (file: File) => {
    setBusy(true); setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/wizard/pdf", { method: "POST", body: form });
      const body = await res.json() as { profile?: BusinessProfile; error?: string };
      if (!res.ok || !body.profile) throw new Error(body.error ?? "Extraction failed");
      setProfile(body.profile); setPath("review");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const sendChat = async () => {
    if (!chatInput.trim() || busy) return;
    const next: ChatMsg[] = [...chat, { role: "user", content: chatInput.trim() }];
    setChat(next); setChatInput(""); setBusy(true); setError("");
    try {
      const body = await api<{ message?: string; profile?: BusinessProfile }>("/api/wizard/chat",
        { method: "POST", body: JSON.stringify({ messages: next.slice(-15) }) });
      if (body.profile) { setProfile(body.profile); setPath("review"); }
      else setChat([...next, { role: "assistant", content: body.message ?? "Tell me more." }]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const provision = async (p: BusinessProfile) => {
    setBusy(true); setError("");
    try {
      const { slug } = await api<{ slug: string }>("/api/wizard/provision", { method: "POST", body: JSON.stringify({ profile: p }) });
      nav(`/b/${slug}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-sm text-slate-500 hover:text-slate-300">← Simple Agents</Link>
        <h1 className="mt-4 text-3xl font-bold">Create your demo business</h1>
        <p className="mt-2 text-slate-400">Free, no signup. It lives for 7 days, then vanishes.</p>
        {error && <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}

        {path === "pick" && (
          <div className="mt-8 space-y-8">
            <div>
              <h2 className="font-semibold text-slate-300">Fastest: start from a template</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {TEMPLATES.map((t) => (
                  <button key={t.id} disabled={busy} onClick={() => provisionTemplate(t.id)}
                          className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-center hover:border-emerald-500/50 disabled:opacity-50">
                    <div className="text-2xl">{t.emoji}</div>
                    <div className="mt-1 text-xs">{t.label}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <button onClick={() => fileRef.current?.click()} disabled={busy}
                      className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-left hover:border-emerald-500/50 disabled:opacity-50">
                <h2 className="font-semibold">📄 Upload your price list (PDF)</h2>
                <p className="mt-1 text-sm text-slate-400">{busy ? "Reading your PDF…" : "We'll turn it into a bookable service catalog."}</p>
              </button>
              <input ref={fileRef} type="file" accept="application/pdf" className="hidden"
                     onChange={(e) => e.target.files?.[0] && uploadPdf(e.target.files[0])} />
              <button onClick={() => setPath("chat")} disabled={busy}
                      className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-left hover:border-emerald-500/50">
                <h2 className="font-semibold">💬 Describe it in chat</h2>
                <p className="mt-1 text-sm text-slate-400">Answer a few questions, we'll do the rest.</p>
              </button>
            </div>
          </div>
        )}

        {path === "chat" && (
          <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {chat.map((m, i) => (
                <p key={i} className={m.role === "user" ? "text-right" : ""}>
                  <span className={`inline-block max-w-[85%] rounded-xl px-4 py-2 text-sm ${m.role === "user" ? "bg-emerald-500/20" : "bg-slate-800"}`}>{m.content}</span>
                </p>
              ))}
              {busy && <p className="text-sm text-slate-500">Thinking…</p>}
            </div>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void sendChat(); }}>
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="e.g. I run a small nail studio…"
                     className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm" />
              <button disabled={busy} className="rounded-xl bg-emerald-500 px-5 py-2 font-semibold text-slate-950 disabled:opacity-50">Send</button>
            </form>
          </div>
        )}

        {path === "review" && profile && (
          <div className="mt-8"><ProfileReview profile={profile} onConfirm={provision} busy={busy} /></div>
        )}
      </div>
    </main>
  );
}
```

(Turnstile: when `TURNSTILE_SITE_KEY` is configured, add the Turnstile widget script and pass `turnstileToken` in the provision call — leave a clearly-marked constant `TURNSTILE_SITE_KEY = ""` at the top of Wizard.tsx; when empty, skip rendering the widget. The server already skips verification when the secret is unset.)

- [ ] **Step 3: Build + manual smoke** — `npm run build` (expected: success), then `npx wrangler dev` + open `http://localhost:8787/demo`: click the Barber template → should land on `/b/iron-oak-barbers-xxxx` (placeholder page). Chat and PDF paths need `OPENROUTER_API_KEY` in `.dev.vars` — verify the chat path live with one exchange.

- [ ] **Step 4: Commit** — `git add -A && git commit -m "feat: wizard UI with template, PDF and chat paths"`

---

### Task 15: Business page — live calendar, connect panel, FOMO counter

**Files:**
- Replace: `ui/src/pages/Business.tsx`
- Create: `ui/src/components/CalendarView.tsx`, `ui/src/components/ConnectPanel.tsx`

**Interfaces:**
- Consumes: `useAgent` from `agents/react` (WebSocket state sync — `useAgent({ agent: "business-agent", name: slug, onStateUpdate, onMessage })`; the kebab-case agent name maps to the `BusinessAgent` binding); `BusinessState`, `AgentActivityEvent`, `Booking` types; FullCalendar react + timegrid.
- Produces:
  - `CalendarView` props: `{ state: BusinessState; activity: AgentActivityEvent | null }` — week view; seeded bookings slate-gray, real bookings emerald; `activity.range` rendered as a flashing background event (display: "background") while `activity` is non-null.
  - `ConnectPanel` props: `{ slug: string }` — shows MCP URL, REST base + OpenAPI link, llms.txt link, copy buttons, tabbed setup instructions (Claude / ChatGPT / any agent), and a "Download agent skill file" button generating a markdown blob client-side.
  - `Business.tsx` composes: header (name, FOMO counter "Queried by agents N times", expiry note), CalendarView, AgentChat (Task 16 — render placeholder `<div id="agent-chat" />` for now), ConnectPanel, bookings list.

- [ ] **Step 1: Implement `ui/src/components/CalendarView.tsx`**

```tsx
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import type { AgentActivityEvent, BusinessState } from "../../../src/types";

const DAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

export default function CalendarView({ state, activity }: { state: BusinessState; activity: AgentActivityEvent | null }) {
  const hours = Object.entries(state.profile.hours).filter(([, h]) => h).map(([d, h]) => ({
    daysOfWeek: [DAY_INDEX[d]], startTime: h!.open, endTime: h!.close,
  }));
  const opens = hours.map((h) => h.startTime).sort()[0] ?? "08:00";
  const closes = hours.map((h) => h.endTime).sort().at(-1) ?? "20:00";

  const events = [
    ...state.bookings.map((b) => ({
      id: b.id, title: b.seeded ? b.serviceName : `★ ${b.serviceName} — ${b.customerName}`,
      start: b.start, end: b.end,
      backgroundColor: b.seeded ? "#334155" : "#10b981",
      borderColor: b.seeded ? "#475569" : "#34d399",
      textColor: b.seeded ? "#cbd5e1" : "#022c22",
    })),
    ...(activity?.range ? [{
      id: "agent-activity", start: activity.range.start, end: activity.range.end,
      display: "background" as const,
      backgroundColor: activity.tool === "book_appointment" ? "#10b98166" : "#f59e0b44",
    }] : []),
  ];

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 [&_.fc]:text-slate-300 [&_.fc-scrollgrid]:border-slate-800">
      {activity && (
        <p className="mb-2 animate-pulse text-sm text-amber-400">
          🤖 Agent activity: {activity.tool.replaceAll("_", " ")} ({activity.source})
        </p>
      )}
      <FullCalendar
        plugins={[timeGridPlugin]}
        initialView="timeGridWeek"
        headerToolbar={{ left: "title", center: "", right: "timeGridWeek,timeGridDay" }}
        businessHours={hours}
        slotMinTime={opens}
        slotMaxTime={closes}
        allDaySlot={false}
        height="auto"
        events={events}
      />
    </div>
  );
}
```

- [ ] **Step 2: Implement `ui/src/components/ConnectPanel.tsx`**

```tsx
import { useState } from "react";

function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-xs text-slate-500">{label}</span>
      <code className="flex-1 overflow-x-auto rounded bg-slate-950 px-2 py-1 text-xs text-emerald-300">{value}</code>
      <button onClick={() => { void navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className="text-xs text-slate-400 hover:text-slate-200">{copied ? "✓" : "copy"}</button>
    </div>
  );
}

export default function ConnectPanel({ slug }: { slug: string }) {
  const origin = window.location.origin;
  const mcpUrl = `${origin}/mcp/${slug}`;
  const restBase = `${origin}/api/b/${slug}`;
  const [tab, setTab] = useState<"claude" | "chatgpt" | "any">("claude");

  const skillMd = `# Booking skill: ${slug}

This business accepts bookings from AI agents via Simple Agents.

- MCP server (Streamable HTTP): ${mcpUrl}
  Tools: get_business_info, list_services, check_availability, book_appointment
- REST fallback: ${restBase} (OpenAPI: ${restBase}/openapi.json)
- Business summary: ${origin}/b/${slug}/llms.txt

Booking flow: list_services → check_availability(serviceId, from: YYYY-MM-DD) → book_appointment(serviceId, start, customerName).
All times are business-local, format YYYY-MM-DDTHH:MM. Demo business — expires after 7 days.
`;

  const download = () => {
    const blob = new Blob([skillMd], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slug}-booking-skill.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-lg font-bold">Connect your own AI agent</h2>
      <p className="mt-1 text-sm text-slate-400">This is the real test — point your assistant at this business and ask it to book something.</p>
      <div className="mt-4 space-y-2">
        <Copyable label="MCP server" value={mcpUrl} />
        <Copyable label="REST API" value={restBase} />
        <Copyable label="llms.txt" value={`${origin}/b/${slug}/llms.txt`} />
      </div>
      <div className="mt-4 flex gap-2">
        {(["claude", "chatgpt", "any"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
                  className={`rounded-lg px-3 py-1 text-sm ${tab === t ? "bg-emerald-500/20 text-emerald-300" : "text-slate-400"}`}>
            {t === "claude" ? "Claude" : t === "chatgpt" ? "ChatGPT" : "Any agent"}
          </button>
        ))}
      </div>
      <div className="mt-3 rounded-lg bg-slate-950 p-4 text-sm text-slate-300">
        {tab === "claude" && (
          <ol className="list-decimal space-y-1 pl-5">
            <li>Open Claude → Settings → Connectors → <b>Add custom connector</b></li>
            <li>Paste the MCP server URL above and save</li>
            <li>Ask: <i>"Check what services this business offers and book me the cheapest one tomorrow."</i></li>
          </ol>
        )}
        {tab === "chatgpt" && (
          <ol className="list-decimal space-y-1 pl-5">
            <li>ChatGPT → Settings → Connectors → enable <b>Developer mode</b></li>
            <li>Add a connector with the MCP server URL above (no auth)</li>
            <li>Ask it to check availability and book a slot</li>
          </ol>
        )}
        {tab === "any" && (
          <p>Give your agent the <b>skill file</b> below, or just the llms.txt URL — it documents the REST API and booking flow.</p>
        )}
      </div>
      <button onClick={download} className="mt-4 rounded-xl border border-emerald-500/40 px-4 py-2 text-sm text-emerald-300 hover:bg-emerald-500/10">
        ⬇ Download agent skill file
      </button>
    </div>
  );
}
```

- [ ] **Step 3: Implement `ui/src/pages/Business.tsx`**

```tsx
import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAgent } from "agents/react";
import type { AgentActivityEvent, BusinessState } from "../../../src/types";
import CalendarView from "../components/CalendarView";
import ConnectPanel from "../components/ConnectPanel";

export default function Business() {
  const { slug } = useParams<{ slug: string }>();
  const [state, setState] = useState<BusinessState | null>(null);
  const [activity, setActivity] = useState<AgentActivityEvent | null>(null);
  const activityTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useAgent<BusinessState | null>({
    agent: "business-agent",
    name: slug!,
    onStateUpdate: (s) => setState(s),
    onMessage: (msg) => {
      try {
        const evt = JSON.parse(msg.data as string) as AgentActivityEvent;
        if (evt.type === "agent_activity") {
          setActivity(evt);
          clearTimeout(activityTimer.current);
          activityTimer.current = setTimeout(() => setActivity(null), 2500);
        }
      } catch { /* non-JSON frames from the SDK are fine to ignore */ }
    },
  });

  if (!state) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        <div className="text-center">
          <p>Loading business… (if this hangs, the demo may have expired)</p>
          <Link to="/demo" className="mt-4 inline-block text-emerald-400">Create a new one →</Link>
        </div>
      </main>
    );
  }

  const realBookings = state.bookings.filter((b) => !b.seeded);

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-8 text-slate-100">
      <div className="mx-auto max-w-6xl">
        <Link to="/" className="text-sm text-slate-500 hover:text-slate-300">← Simple Agents</Link>
        <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">{state.profile.name}</h1>
            <p className="mt-1 text-slate-400">{state.profile.description}</p>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-right">
            <p className="text-2xl font-bold text-amber-400">{state.queryCount}</p>
            <p className="text-xs text-amber-200/70">agent queries so far</p>
          </div>
        </header>
        <p className="mt-2 text-xs text-slate-500">
          Demo business — expires {state.expiresAt.slice(0, 10)}. Gray blocks are sample bookings we seeded; green ones are real agent bookings.
        </p>

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <CalendarView state={state} activity={activity} />
            {realBookings.length > 0 && (
              <div className="rounded-xl border border-emerald-500/30 bg-slate-900 p-4">
                <h2 className="font-semibold text-emerald-400">Agent bookings</h2>
                <ul className="mt-2 space-y-1 text-sm text-slate-300">
                  {realBookings.map((b) => (
                    <li key={b.id}>★ {b.serviceName} — {b.start.replace("T", " ")} — {b.customerName}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="space-y-6">
            <div id="agent-chat" />
            <ConnectPanel slug={slug!} />
          </div>
        </div>
      </div>
    </main>
  );
}
```

Note: `useAgent` connects to `/agents/business-agent/<slug>` over WebSocket (proxied in dev by the Vite config; served by `routeAgentRequest` in the Worker). If the `onMessage` callback signature differs in the installed `agents` version, adapt (it receives a WebSocket `MessageEvent`).

- [ ] **Step 4: Build + manual smoke** — `npm run build && npx wrangler dev`, open a template business from `/demo`: calendar shows seeded gray bookings within business hours; query counter increments when you `curl http://localhost:8787/api/b/<slug>/services`; the amber activity flash appears when you curl `availability`.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: business page with live calendar, FOMO counter, connect panel"`

---

### Task 16: Embedded agent chat UI

**Files:**
- Create: `ui/src/components/AgentChat.tsx`
- Modify: `ui/src/pages/Business.tsx` (replace `<div id="agent-chat" />` with `<AgentChat slug={slug!} services={state.profile.services} />`)

**Interfaces:**
- Consumes: `POST /api/b/:slug/chat` SSE (Task 11 event shapes), `readSse` from `ui/src/lib/api.ts`, `Service` type.
- Produces: `AgentChat` props `{ slug: string; services: Service[] }`. Renders: header "🤖 Watch an agent book this business", suggestion chips (first 3 services → `Book me a ${name.toLowerCase()} tomorrow`), message list where tool calls render as a visible trace (`⚙ check_availability {serviceId, from}` → `✓ 14 slots found` style), input box. Client-side cap: 6 user messages per page load, then show "Demo limit reached — connect your own agent below."

- [ ] **Step 1: Implement `ui/src/components/AgentChat.tsx`**

```tsx
import { useRef, useState } from "react";
import type { Service } from "../../../src/types";
import { readSse } from "../lib/api";

type Entry =
  | { kind: "user" | "assistant"; text: string }
  | { kind: "tool_call"; tool: string; args: Record<string, unknown> }
  | { kind: "tool_result"; tool: string; ok: boolean; summary: string }
  | { kind: "error"; text: string };

function summarize(tool: string, summary: string): string {
  try {
    const data = JSON.parse(summary);
    if (tool === "check_availability") return `${data.slots?.length ?? 0} free slots found`;
    if (tool === "book_appointment") return data.start ? `booked ${data.start.replace("T", " at ")}` : (data.error ?? "done");
    if (tool === "list_services") return `${data.services?.length ?? 0} services`;
    if (data.error) return data.error;
    return "ok";
  } catch { return "ok"; }
}

export default function AgentChat({ slug, services }: { slug: string; services: Service[] }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const sentCount = useRef(0);
  const push = (e: Entry) => setEntries((prev) => [...prev, e]);

  const send = async (text: string) => {
    if (busy || !text.trim() || sentCount.current >= 6) return;
    sentCount.current += 1;
    push({ kind: "user", text });
    setInput(""); setBusy(true);
    const history = [...entries.filter((e): e is Extract<Entry, { kind: "user" | "assistant" }> =>
      e.kind === "user" || e.kind === "assistant"), { kind: "user" as const, text }]
      .slice(-10).map((e) => ({ role: e.kind, content: e.text }));
    try {
      const res = await fetch(`/api/b/${slug}/chat`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok) throw new Error("agent unavailable");
      await readSse(res, (evt: any) => {
        if (evt.type === "assistant") push({ kind: "assistant", text: evt.content });
        if (evt.type === "tool_call") push({ kind: "tool_call", tool: evt.tool, args: evt.args });
        if (evt.type === "tool_result") push({ kind: "tool_result", tool: evt.tool, ok: evt.ok, summary: evt.summary });
        if (evt.type === "error") push({ kind: "error", text: evt.error });
      });
    } catch {
      push({ kind: "error", text: "The demo agent hit a snag — try again." });
    } finally { setBusy(false); }
  };

  const limitReached = sentCount.current >= 6;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <h2 className="font-bold">🤖 Watch an agent book this business</h2>
      <p className="mt-1 text-xs text-slate-500">A live AI assistant using this business's real MCP tools.</p>
      <div className="mt-3 max-h-80 space-y-2 overflow-y-auto text-sm">
        {entries.map((e, i) => {
          if (e.kind === "user") return <p key={i} className="text-right"><span className="inline-block rounded-xl bg-emerald-500/20 px-3 py-1.5">{e.text}</span></p>;
          if (e.kind === "assistant") return <p key={i}><span className="inline-block rounded-xl bg-slate-800 px-3 py-1.5">{e.text}</span></p>;
          if (e.kind === "tool_call") return (
            <p key={i} className="font-mono text-xs text-amber-400">⚙ {e.tool} {JSON.stringify(e.args)}</p>);
          if (e.kind === "tool_result") return (
            <p key={i} className={`font-mono text-xs ${e.ok ? "text-emerald-400" : "text-red-400"}`}>{e.ok ? "✓" : "✗"} {summarize(e.tool, e.summary)}</p>);
          return <p key={i} className="text-xs text-red-400">{e.text}</p>;
        })}
        {busy && <p className="animate-pulse text-xs text-slate-500">agent is working…</p>}
      </div>
      {entries.length === 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {services.slice(0, 3).map((s) => (
            <button key={s.id} onClick={() => void send(`Book me a ${s.name.toLowerCase()} tomorrow`)}
                    className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:border-emerald-500/50">
              Book me a {s.name.toLowerCase()} tomorrow
            </button>
          ))}
        </div>
      )}
      {limitReached ? (
        <p className="mt-3 text-xs text-amber-400">Demo limit reached — connect your own agent below.</p>
      ) : (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask the agent to book something…"
                 className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          <button disabled={busy} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Send</button>
        </form>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Wire into Business.tsx** — replace `<div id="agent-chat" />` with `<AgentChat slug={slug!} services={state.profile.services} />` and add the import.

- [ ] **Step 3: Build + full manual run** — `npm run build && npx wrangler dev` (with `OPENROUTER_API_KEY` in `.dev.vars`): create a template business, click a suggestion chip, and verify the full magic moment: tool trace appears in chat → amber flash sweeps the calendar during `check_availability` → green booking lands → FOMO counter increments → booking listed under "Agent bookings".

- [ ] **Step 4: Commit** — `git add -A && git commit -m "feat: embedded agent chat with visible tool trace"`

---

### Task 17: Deploy, README, E2E checklist

**Files:**
- Create: `README.md`
- Modify: `wrangler.jsonc` (real D1 database_id)

**Interfaces:** none — operational task.

- [ ] **Step 1: Create real resources + deploy**

```bash
npx wrangler d1 create simple-agents-db
# copy the returned database_id into wrangler.jsonc d1_databases[0].database_id
npx wrangler d1 migrations apply simple-agents-db --remote
npx wrangler secret put OPENROUTER_API_KEY   # paste key when prompted
npm run deploy
```
Expected: deploy succeeds; note the `*.workers.dev` URL.

- [ ] **Step 2: Write `README.md`** — cover: what this is (one paragraph + link to spec), architecture sketch (Worker + BusinessAgent DO + BusinessMcp + D1), local dev (`npm i`, `.dev.vars` from example, `npx wrangler dev` + `npm run build` first or `vite dev` proxy mode), test (`npm test`), deploy steps (as Step 1), env/model config (`MODEL_EXTRACTION`, `MODEL_WIZARD`, `MODEL_AGENT` — OpenRouter model IDs, swappable without code changes), and the manual E2E checklist below.

- [ ] **Step 3: Manual E2E checklist against the deployed URL** (record results in the README as a checklist):

1. Landing page renders; stats line appears after a few demos exist.
2. Template path: pick Barber → business page in <5s; calendar shows gray seeded bookings inside business hours; one afternoon fully blocked.
3. Embedded agent: suggestion chip → visible tool trace → amber availability flash on calendar → green booking lands → counter increments.
4. PDF path: upload a real pricing PDF → sensible service table → provision works.
5. Chat path: 2-3 exchanges → profile review → provision works.
6. BYO agent: add `https://<worker>/mcp/<slug>` as a Claude custom connector → ask Claude to book → booking appears live on the calendar (this validates the whole thesis — do it for real).
7. `llms.txt` and `openapi.json` load; `curl` the REST availability + booking flow.
8. Unknown slug → 410 page behavior; waitlist form accepts an email (check D1: `npx wrangler d1 execute simple-agents-db --remote --command "SELECT * FROM waitlist"`).

- [ ] **Step 4: Commit** — `git add -A && git commit -m "docs: README with deploy instructions and E2E checklist"`

---

## Post-plan self-review notes (already applied)

- Spec coverage: landing (T13), wizard 3 paths + prepopulation copy (T9/T10/T14), agent surface MCP/REST/llms.txt/OpenAPI (T6/T7), connect panel + skill file (T15), embedded agent + tool trace (T11/T16), live calendar + activity highlights (T5 broadcast + T15), FOMO counter (T5 queryCount + T15), waitlist + stats (T12), expiry (T5), Turnstile (T9, optional), metrics events (T6/T7/T9), OpenRouter per-feature models (T8). Per-IP rate limiting was added post-review via the Workers Rate Limiting binding (`ratelimits` in wrangler.jsonc + `src/rate-limit.ts` middleware on the chat/pdf/template endpoints), complementing the message caps (T11/T16) + Turnstile.
- The `agents` SDK APIs (`Agent`, `McpAgent.serve`, `getAgentByName`, `useAgent`, `this.broadcast`, `this.schedule`, `ctx.props`) were verified against current docs at plan time; if any signature drifted, consult the package README and preserve this plan's inter-task interfaces.
