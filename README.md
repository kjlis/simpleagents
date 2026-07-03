# Simple Agents

Simple Agents is a landing page + live demo that makes small, non-technical businesses "agent-ready": every demo business gets a per-business MCP server, REST API, and `llms.txt` that personal AI agents (Claude, ChatGPT, Codex-style tools) can use to discover services, check availability, and book appointments. The embedded agent on each business page books against a real, live calendar — the visitor watches the tool-call trace and sees the booking land in real time. It is a validation instrument, not the product: the goal is to answer "does anyone care?" before building further. See the full design rationale in [`docs/superpowers/specs/2026-07-02-simple-agents-mvp-design.md`](docs/superpowers/specs/2026-07-02-simple-agents-mvp-design.md) and the task-by-task implementation plan in [`docs/superpowers/plans/2026-07-02-simple-agents-mvp.md`](docs/superpowers/plans/2026-07-02-simple-agents-mvp.md).

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Cloudflare Worker  (src/server.ts — Hono + Agents SDK)         │
│                                                                 │
│  Hono routes                                                    │
│    /api/wizard/*          demo wizard (template/pdf/chat/       │
│    /api/b/:slug/*           provision)                          │
│    /api/waitlist          waitlist signup                       │
│    /api/stats             aggregate query counter               │
│    /b/:slug/llms.txt      agent-readable business file          │
│    /mcp/:slug             BusinessMcp McpAgent (SSE)            │
│    /agents/*              Agents SDK WebSocket state sync       │
│                                                                 │
│  Durable Objects                                                │
│    BusinessAgent (per slug)                                     │
│      • state: BusinessProfile, bookings[], queryCount           │
│      • slot engine: business hours → free-slot grid →          │
│          subtract booked slots (pure TS, ~100 lines)            │
│      • seeded bookings at provisioning (~50% occupancy,         │
│          one blocked afternoon on day 1)                        │
│      • WebSocket state sync + AgentActivityEvent broadcasts     │
│          (calendar flash on check_availability, live booking    │
│           land on book_appointment)                             │
│      • 7-day expiry via scheduled alarm; expired/unknown → 410  │
│    BusinessMcp (McpAgent, per slug)                             │
│      • mounted at /mcp/:slug; slug injected via ctx.props       │
│      • delegates all MCP tools to BusinessAgent via RPC         │
│      • tools: get_business_info, list_services,                 │
│               check_availability, book_appointment              │
│                                                                 │
│  D1 (simple-agents-db)                                         │
│    businesses  — slug index + provision timestamp               │
│    waitlist    — email signups                                  │
│    events      — funnel metrics (wizard starts/completions,     │
│                   agent queries, BYO connections, waitlist)     │
│                                                                 │
│  OpenRouter (OpenAI-compatible)                                 │
│    MODEL_EXTRACTION  PDF → service catalog extraction           │
│    MODEL_WIZARD      chat wizard question loop                  │
│    MODEL_AGENT       embedded agent tool loop                   │
│    (env vars — swap models without code changes)                │
│                                                                 │
│  Static assets: Vite + React SPA (ui/ → dist/client/)          │
│    /          Landing page (FOMO pitch, evidence, waitlist)     │
│    /demo      Demo wizard (template grid / PDF / chat)          │
│    /b/:slug   Business page (calendar, agent chat, connect)     │
└─────────────────────────────────────────────────────────────────┘
```

**Key design choices:**
- One Cloudflare Worker project; no separate backend.
- `BusinessAgent` is the single source of truth per business — the MCP server, REST API, embedded agent, and live calendar all read from and write to the same DO state.
- All LLM calls go through `src/llm.ts` → OpenRouter. Model IDs are env vars (`MODEL_EXTRACTION`, `MODEL_WIZARD`, `MODEL_AGENT`) with in-code defaults; changing a model is a config change, not a code change.
- The slot engine is hand-rolled pure TypeScript (`src/slots.ts`); no external booking-system dependency.

---

## Local development

### Prerequisites

- Node 20+
- A real OpenRouter API key (required for the wizard PDF/chat paths and the embedded agent; the slot engine, templates, and REST API work without it)

### Setup

```bash
npm install
cp .dev.vars.example .dev.vars
# Edit .dev.vars and fill in OPENROUTER_API_KEY
```

### Build the UI

```bash
npm run build
```

This runs `vite build` and outputs the SPA to `dist/client/`, which Wrangler serves as static assets.

### Start the dev server

```bash
npx wrangler dev
```

Serves the API and the built SPA together on `http://localhost:8787`. The Worker picks up `.dev.vars` automatically.

**Alternatively**, run the Vite dev server for fast UI iteration with hot-module replacement:

```bash
npx vite dev          # proxies /api/* and /mcp/* to :8787
```

(Requires Wrangler dev to be running in a separate terminal for API calls to resolve.)

### Run tests

```bash
npm test
```

Runs the full Vitest suite under `@cloudflare/vitest-pool-workers` (real Workers runtime, D1 in-memory). Tests never hit the network — `fetch` is stubbed globally and an unmocked-request guard throws on any unintended outbound call.

---

## Deploy

> **Note:** the deploy steps below are documented for when Cloudflare credentials exist. They are not executed as part of this repository's CI.

```bash
# 1. Authenticate
wrangler login

# 2. Create the D1 database
wrangler d1 create simple-agents-db
#    → paste the returned database_id into wrangler.jsonc under d1_databases[0].database_id

# 3. Apply migrations
wrangler d1 migrations apply simple-agents-db --remote

# 4. Set the OpenRouter secret
wrangler secret put OPENROUTER_API_KEY

# 5. Set the Turnstile secret (see below)
wrangler secret put TURNSTILE_SECRET

# 6. Build and deploy
npm run deploy
```

**Cloudflare Turnstile is active in production.** The site key is public config committed in `wrangler.jsonc` (`vars.TURNSTILE_SITE_KEY`); the frontend fetches it from `GET /api/config` at runtime so the wizard UI never hardcodes it. The matching `TURNSTILE_SECRET` is a real secret and must be set with `wrangler secret put TURNSTILE_SECRET` — it is never committed. `POST /api/wizard/template` and `POST /api/wizard/provision` verify the submitted token server-side; when `TURNSTILE_SECRET` is unset (local dev, tests), verification is skipped and the wizard UI hides the widget entirely.

The Turnstile widget is domain-bound to `simpleagents.io` (and `www.simpleagents.io`), the canonical host configured via `routes` in `wrangler.jsonc` as a custom domain. **Business creation from the raw `*.workers.dev` URL will fail Turnstile verification by design** once the widget is enabled — always test the wizard against `simpleagents.io`, not the `workers.dev` origin.

---

## Manual E2E checklist

Run these checks against the deployed URL after every deploy. All items should pass before marking a release complete.

- [ ] **Landing renders + stats** — open the root URL; hero, evidence strip, "how it works" section, and the live agent-query counter all render; the counter shows a non-error value (zero is fine on a fresh deploy).

- [ ] **Template path: calendar seeded with blocked afternoon** — click "See if an agent can book your business", choose any template (e.g. Tennis & Padel Club), confirm. The business page loads; the week-view calendar shows sample bookings at ~50% occupancy and a contiguous fully-booked stretch in the afternoon of the current day.

- [ ] **Embedded agent: chip → tool trace → amber flash → green booking → counter** — on the business page, click one of the suggestion chips (e.g. "Book me a court tomorrow evening"). Verify in the AgentChat panel: `check_availability` tool call appears as amber monospace trace; the calendar time range flashes amber while the agent queries; a `book_appointment` call lands; the booking appears on the calendar in real time (green); the "queried by agents N times" counter increments.

- [ ] **PDF path** — from the wizard, choose "Upload a PDF pricing list"; upload a real or sample service-menu PDF; confirm the extracted service catalog looks reasonable; click confirm to provision a business and reach its page.

- [ ] **Chat path** — from the wizard, choose "Describe your business"; answer the 3–4 questions; confirm the compiled catalog; provision and reach the business page.

- [ ] **BYO Claude custom connector books via `/mcp/<slug>`** — copy the MCP endpoint URL from the "Connect your agent" panel on the business page; add it as a custom connector in Claude (or another MCP-compatible client); ask the agent to book an appointment; verify the booking appears on the business-page calendar in real time.

- [ ] **`llms.txt` + `openapi.json` + curl REST flow** — run:
  ```bash
  SLUG=<your-slug>
  BASE=https://simpleagents.io
  curl $BASE/b/$SLUG/llms.txt          # should return agent-readable business description
  curl $BASE/api/b/$SLUG/openapi.json   # should return OpenAPI spec JSON
  curl "$BASE/api/b/$SLUG/availability?serviceId=<id>&from=$(date +%Y-%m-%d)&days=3"
  # pick a start from the slots array, then:
  curl -X POST $BASE/api/b/$SLUG/bookings \
    -H 'Content-Type: application/json' \
    -d '{"serviceId":"<id>","start":"<slot-start>","customerName":"E2E Test"}'
  # should return 201 with booking object
  ```

- [ ] **Unknown slug → 410 + waitlist row in D1** — request `/api/b/does-not-exist/info`; response must be HTTP 410 with `{ "error": "This demo business expired. Create a new one at the homepage." }`. Then submit an email via the waitlist form on the landing page; verify a row appears in the `waitlist` D1 table (`wrangler d1 execute simple-agents-db --remote --command "SELECT * FROM waitlist ORDER BY created_at DESC LIMIT 1"`).
