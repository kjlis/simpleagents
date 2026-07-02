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

Target: horizontal (all appointment-based SMBs), with vertical-flavored demo
templates (tennis club, barber, restaurant). English only. Localization and vertical
narrowing come after validation.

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

- **Templates:** one-click samples (tennis club, barber, restaurant).
- **PDF upload:** pricing list → LLM extracts service catalog → user confirms/edits.
- **Chat:** 3–4 conversational questions → LLM compiles the catalog → user confirms.

On confirm: provision the business — unique slug, plausible auto-generated
availability for the next 7 days, business page at `/b/<slug>`. Demo businesses
expire after 7 days. Cloudflare Turnstile gates creation.

### 3. Agent surface (the product, in miniature)

Per business, at stable URLs:

- **Remote MCP server** at `/mcp/<slug>` with four tools:
  `get_business_info`, `list_services`, `check_availability`, `book_appointment`.
- **REST API:** same four capabilities as JSON endpoints + OpenAPI spec.
- **llms.txt:** agent-readable business description at `/b/<slug>/llms.txt`.
- **"Connect your agent" panel:** copy-paste setup for Claude (custom connector),
  ChatGPT, and a downloadable skill/instruction file for Codex-style agents.

### 4. Embedded agent

Chat panel on the business page running our own agent, connected to that business's
**real MCP tools** (same surface a BYO agent hits — honest proof, not a scripted bot).

- Suggestion chips ("Book me a court tomorrow evening") to kick off.
- Tool-call trace rendered visibly: *checking availability… booking… confirmed.*
- Booking appears in the business's bookings list in real time.
- Token caps per session + rate limits control cost.

### 5. FOMO dashboard

Business page shows "Your business has been queried by agents N times." Every
MCP/API hit increments the counter. Retention hook + evidence engine for the
positioning.

## Architecture

**Single Cloudflare Worker project** (Workers + Agents SDK):

- **Static assets:** landing page, wizard UI, business page UI.
- **Durable Object per business** (Agents SDK `McpAgent` pattern): holds profile,
  availability, bookings, query counts. MCP sessions route to it natively;
  real-time booking updates via WebSocket come free.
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
- Rate limits per IP and per business; Turnstile on business creation.

## Testing

- Unit tests for booking logic and MCP tool handlers (Vitest + Workers pool).
- Manual end-to-end run of the full funnel, including a real BYO connection
  from Claude.

## Metrics logged

Wizard starts/completions per path, embedded-agent bookings, BYO agent connections
(MCP requests from non-embedded clients), waitlist signups, per-business and
aggregate agent query counts.

## Out of scope (MVP)

Business auth/accounts, payments, real calendar sync, notifications, multi-staff,
i18n, the AI receptionist, agent-to-agent payments.
