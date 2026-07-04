# Simple Agents — MVP Design

**Date:** 2026-07-02
**Status:** Approved for planning
**Scope:** Landing page + live demo funnel (validation instrument, not the product)

## Vision & context

Simple Agents makes small, non-technical businesses "agent-ready": every registered
business gets a programmatic surface (MCP server, REST API, llms.txt) that personal
AI agents can use to discover services, check availability, and book appointments.
The long-term bet: personal agents become a major channel for interacting with local
businesses, and the long tail of SMBs (not on OpenTable/Booksy/Playtomic) has no path
to that traffic today.

The MVP does **not** build the business. It builds a validation instrument: a landing
page with a live demo that answers "does anyone care?" as cheaply as possible.

## Positioning

**Agent-FOMO:** *"AI agents are already booking appointments. Can they book yours?"*

The claim is backed two ways:
1. Real evidence: Google AI Mode books beauty appointments via Booksy/Vagaro;
   ChatGPT agent and Operator book restaurants and services.
2. The demo itself: the visitor watches a real agent query and book their own
   business through the same endpoints any agent would use.

Target: horizontal (all appointment-based SMBs), with a broad grid of
vertical-flavored demo templates covering the major professions (see Demo wizard).
English only. Localization and vertical narrowing come after validation.

## Validation criteria (decided before launch)

Evaluate ~6 weeks after launch:

- **Continue signals:** 100+ demo businesses created; ≥5% of demo creators join
  the waitlist; ≥5 BYO-agent connections (visitors wiring their own
  Claude/ChatGPT/Codex to their demo business); 2–3 real business owners saying
  yes to paying (e.g., ~100 zł/month) in face-to-face conversations.
- **Kill signals:** all of the above missed → drop, or pivot to white-labeling the
  agent layer to vertical SaaS vendors.
- **Parallel offline track (no code):** 10–15 conversations with real local business
  owners, demo shown in person. This is the actual market validation; the landing
  page funnel over-indexes on AI-curious builders.

## User journey

1. Visitor lands on the page, reads the FOMO pitch and evidence.
2. Clicks "See if an agent can book your business" → demo wizard (no signup).
3. Creates a business via one of three paths (template / PDF upload / chat).
4. Lands on their business page: services, availability, agent endpoints, and an
   embedded agent chat panel.
5. **Magic moment:** the embedded agent finds a slot and books it, tool-call trace
   visible, booking appears in the bookings list in real time.
6. Optionally connects their own agent (Claude/ChatGPT/Codex) via the
   "Connect your agent" panel and repeats the booking from outside.
7. Joins the waitlist to "make my real business agent-ready."

## Components

### 1. Landing page

Static site served from Cloudflare Workers static assets.

- **Hero:** FOMO headline + single CTA ("free, 2 minutes, no signup").
- **Evidence strip:** 3 cards citing real agentic-booking launches (Google AI Mode,
  ChatGPT agent, Operator) with sources.
- **How it works:** Describe your business → We make it agent-readable → Watch an
  AI book you.
- **Live counter:** aggregate agent queries served across all demo businesses.
- **Waitlist form:** email → D1 table.

### 2. Demo wizard (no signup)

Three entry paths converging on one structured **business profile**
(name, description, services with duration/price, opening hours):

- **Templates:** one-click sample businesses covering the major appointment-based
  professions — the template grid itself is marketing ("is *your* profession
  here?"). Initial set of 12: tennis/padel club, barber, hair & beauty salon,
  restaurant, massage/spa, physiotherapist, dentist, personal trainer,
  yoga/pilates studio, car mechanic, plumber/electrician (home services with
  time-window visits), pet groomer. Each template ships a realistic name,
  description, service catalog with durations/prices, and business hours; adding
  a template is data-only (one JSON/TS entry, no code changes).
- **PDF upload:** pricing list → LLM extracts service catalog → user confirms/edits.
- **Chat:** 3–4 conversational questions → LLM compiles the catalog → user confirms.

On confirm: provision the business — unique slug, business page at `/b/<slug>`,
and a **prepopulated calendar**: slots generated from the provided business hours
for the next 7 days, seeded with realistic sample bookings (~half-full, clustered
around peak hours, a couple of fully-booked stretches). The wizard tells the user
explicitly: *"We've added your business hours and some sample bookings so you can
watch an agent hunt for a free slot."* This makes the demo honest — the agent must
actually search, not grab the first slot. Demo businesses expire after 7 days.
Cloudflare Turnstile gates creation.

### 3. Agent surface (the product, in miniature)

Per business, at stable URLs:

- **Remote MCP server** at `/mcp/<slug>` with four tools:
  `get_business_info`, `list_services`, `check_availability`, `book_appointment`.
- **REST API:** same four capabilities as JSON endpoints + OpenAPI spec.
- **llms.txt:** agent-readable business description at `/b/<slug>/llms.txt`.
- **"Connect your agent" panel:** copy-paste setup for Claude (custom connector),
  ChatGPT, and a downloadable skill/instruction file for Codex-style agents.

### 4. Live calendar view

The business page shows a week-view calendar (FullCalendar, MIT core — or an
equivalent MIT-licensed component; do not hand-roll the grid) rendering business
hours, seeded sample bookings, and free slots, fed live from the business DO over
WebSocket. It doubles as the agent-activity visualization:

- When the agent calls `check_availability`, the queried time range flashes as a
  background highlight — the visitor watches the agent search.
- When the agent calls `book_appointment`, the booking visibly lands on the
  calendar in real time.

### 5. Embedded agent

Chat panel on the business page running our own agent, connected to that business's
**real MCP tools** (same surface a BYO agent hits — honest proof, not a scripted bot).

- Suggestion chips ("Book me a court tomorrow evening") to kick off.
- Tool-call trace rendered visibly: *checking availability… booking… confirmed.*
- Booking appears on the live calendar and in the bookings list in real time.
- Token caps per session + rate limits control cost.

### 6. Platform discovery layer (added 2026-07-03)

The platform itself is agent-readable, so an agent can discover businesses
without being handed a slug:

- **Root `GET /llms.txt`:** what Simple Agents is, how to search businesses,
  how each business exposes MCP/REST, time-format conventions.
- **REST:** `GET /api/businesses?q=<query>&limit=<n>` → active (non-expired)
  businesses from D1: slug, name, profession, created date, and endpoint URLs
  (per-business MCP, REST base, llms.txt, page).
- **Platform MCP at `POST /mcp`** (no slug): tools `search_businesses(query?,
  profession?, limit?)`, `get_business(slug)` (profile + endpoints + usage
  instructions), `list_professions()` (template categories with counts).
  Routing: exact `/mcp` → platform server; `/mcp/<slug>` → business server.

Discovery flow for agents: platform MCP or /api/businesses → pick a business →
connect to its per-business endpoints → book.

### 7. Concurrent resources (added 2026-07-04)

Businesses can host multiple bookings at the same time via **resources**:
tables at a restaurant (with seat capacity), barbers at a barbershop, courts
at a tennis club (with attributes like surface and indoor/outdoor).

- **Model:** `Resource { id, name, capacity?, attributes? }`;
  `BusinessProfile.resources: Resource[]` (min 1); `Service.resourceIds?`
  restricts which resources a service can use (default: all);
  `Booking.resourceId` + optional `partySize`.
- **Availability:** a slot is free when at least one eligible resource is
  unbooked for the window; `check_availability` accepts optional `partySize`
  (capacity filter) and returns `freeResources` per slot. `book_appointment`
  accepts optional `resourceId` (preference) and `partySize`; auto-assigns
  the first free eligible resource otherwise and returns the assignment.
- **Seeding:** sample bookings spread across resources; the fully-booked
  afternoon stretch blocks ALL resources in that window.
- **Legacy:** profiles provisioned before this change are defaulted to a
  single "Main" resource on read (no data migration needed; demo data is
  ephemeral).
- **Templates:** all 12 templates define realistic resources (e.g. tennis:
  4 tennis courts with surface + indoor/outdoor attributes and 2 padel
  courts; restaurant: 5 tables with capacities 2/2/4/4/6 and services
  reshaped to a party-size reservation model; barber: 3 named barbers).
- **Calendar UI:** FullCalendar's resource-lane view is premium (non-MIT),
  so the business page uses a custom **DayLanes** component: a 7-day
  selector row on top, then vertical lanes per resource (lane header: name
  + attribute/capacity chips) over a shared time axis. Clicking a booking
  opens a details popover (service, time, resource, customer, party size);
  agent-activity flashes span the affected lanes. Grid scrolls horizontally
  inside its own container on small screens.

### 8. FOMO dashboard

Business page shows "Your business has been queried by agents N times." Every
MCP/API hit increments the counter. Retention hook + evidence engine for the
positioning.

## Architecture

**Single Cloudflare Worker project** (Workers + Agents SDK):

- **Static assets:** landing page, wizard UI, business page UI.
- **Durable Object per business** (Agents SDK `McpAgent` pattern): holds profile,
  availability, bookings, query counts. MCP sessions route to it natively;
  real-time calendar/booking updates via WebSocket come free.
- **Slot engine built in-house** (~100 lines of pure TypeScript in the business DO):
  business hours per weekday → slot grid at service-duration intervals → subtract
  booked slots. No OSS booking system dependency — evaluated cal.diy (full Cal.com
  fork: Postgres + Node monolith, user/event-type tenancy model) and rejected it
  for the MVP as operationally heavy and mismatched with ephemeral per-visitor
  businesses. It remains a candidate scheduling backend post-validation, and its
  API shape (`GET /v2/slots`, `POST /v2/bookings`) maps cleanly onto our MCP tools.
- **D1:** waitlist emails, business slug index, funnel metrics.
- **LLM access via OpenRouter** (OpenAI-compatible API) for all model calls —
  PDF extraction, chat wizard, embedded agent. Model IDs are per-feature
  configuration (cheap model for extraction, stronger model for the agent), so
  swapping models is a config change, not a code change.
- Deploy to `workers.dev` first; custom domain later.

Alternative considered and rejected: stateless Worker + D1 for everything — simpler
mental model but hand-rolled MCP session handling and real-time updates; per-business
isolation is the natural shape of this workload.

## Error handling

- PDF extraction failure → fall back to chat path with a friendly message.
- Agent/tool errors → graceful retry message in the chat panel.
- Expired business → "this demo expired — create a new one" page.
- Rate limits per IP and per business; Turnstile on business creation
  (enabled 2026-07-03: widget bound to simpleagents.io, site key delivered to
  the UI via GET /api/config; deep-link template flow shows a confirm step
  with the widget instead of auto-provisioning when Turnstile is active).
- Production host: simpleagents.io (custom domain on the Worker); workers.dev
  remains reachable but business creation there fails Turnstile by design.

## Testing

- Unit tests for the slot engine (business hours → free slots, booking conflicts,
  sample-booking seeding) and MCP tool handlers (Vitest + Workers pool).
- Manual end-to-end run of the full funnel, including a real BYO connection
  from Claude.

## Metrics logged

Wizard starts/completions per path, embedded-agent bookings, BYO agent connections
(MCP requests from non-embedded clients), waitlist signups, per-business and
aggregate agent query counts.

## Out of scope (MVP)

Business auth/accounts, payments, real calendar sync, notifications, multi-staff,
i18n, the AI receptionist, agent-to-agent payments.
