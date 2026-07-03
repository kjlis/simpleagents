import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { TEMPLATES } from "../../../src/templates";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { BlurFade } from "../components/magicui/blur-fade";
import { DotPattern } from "../components/magicui/dot-pattern";
import { Marquee } from "../components/magicui/marquee";
import { NumberTicker } from "../components/magicui/number-ticker";
import {
  AnimatedSpan,
  Terminal,
  TypingAnimation,
} from "../components/magicui/terminal";
import Nav, { Wordmark } from "../components/Nav";
import { focusRing, inkButton } from "../components/ui";
import { usePrefersReducedMotion } from "../lib/useReducedMotion";

const EVIDENCE = [
  {
    title: "Google AI Mode books appointments",
    body: "Google's AI Mode already books beauty appointments and event tickets through partners like Booksy and Vagaro.",
    href: "https://techcrunch.com/2025/11/04/googles-ai-mode-gets-new-agentic-capabilities-to-help-book-event-tickets-and-beauty-appointments/",
    source: "techcrunch.com",
  },
  {
    title: "ChatGPT acts on the web",
    body: "ChatGPT agent browses, fills forms, and completes bookings on real websites on users' behalf.",
    href: "https://openai.com/index/introducing-chatgpt-agent/",
    source: "openai.com",
  },
  {
    title: "Personal agents are going mainstream",
    body: "OpenAI's Operator books restaurants and orders groceries. Anthropic's Claude connects to businesses over MCP.",
    href: "https://venturebeat.com/ai/meet-openais-operator-an-ai-agent-that-uses-the-web-to-book-you-dinner-reservations-order-tickets-compile-grocery-lists-and-more",
    source: "venturebeat.com",
  },
];

const STEPS = [
  [
    "Describe your business",
    "Pick a template, upload a price list PDF, or answer a few questions in chat.",
  ],
  [
    "We make it agent-readable",
    "You instantly get a live MCP server, REST API, and llms.txt for your business — plus a calendar with your hours and some sample bookings.",
  ],
  [
    "Watch an agent book you",
    "An AI assistant checks your real availability and books a free slot in front of your eyes. Then try it with your own ChatGPT or Claude.",
  ],
];

function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <BlurFade delay={delay} inView className={className}>
      {children}
    </BlurFade>
  );
}

// [text, isAgentLine, isStrong]
type TraceLine = [string, boolean, boolean];

const TRACES: { id: string; label: string; lines: TraceLine[] }[] = [
  {
    id: "barber",
    label: "barber",
    lines: [
      ["▸ connect …/mcp/iron-oak-barbers", false, false],
      ["✓ 4 tools discovered", true, false],
      ['▸ check_availability { from: "2026-07-04" }', false, false],
      ["✓ 5 free slots found", true, false],
      ['▸ book_appointment { start: "Fri 14:00" }', false, false],
      ["✓ booked — Haircut, Fri 2:00 PM, $28", true, true],
    ],
  },
  {
    id: "tennis",
    label: "tennis club",
    lines: [
      ["▸ connect …/mcp/sunny-court", false, false],
      ["✓ 4 tools discovered", true, false],
      ['▸ check_availability { from: "2026-07-04" }', false, false],
      ["✓ 7 free slots found", true, false],
      ['▸ book_appointment { start: "Sat 18:00" }', false, false],
      ["✓ booked — Court rental, Sat 6:00 PM, $30", true, true],
    ],
  },
  {
    id: "dentist",
    label: "dentist",
    lines: [
      ["▸ connect …/mcp/brightside-dental", false, false],
      ["✓ 4 tools discovered", true, false],
      ['▸ check_availability { from: "2026-07-06" }', false, false],
      ["✓ 3 free slots found", true, false],
      ['▸ book_appointment { start: "Mon 09:30" }', false, false],
      ["✓ booked — Check-up, Mon 9:30 AM, $75", true, true],
    ],
  },
];

function BookingTrace() {
  const reduced = usePrefersReducedMotion();
  const [tabIndex, setTabIndex] = useState(0);
  const [cycle, setCycle] = useState(0);
  const active = TRACES[tabIndex];

  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setCycle((c) => c + 1), 9000);
    return () => clearInterval(id);
  }, [reduced]);

  const tabs = (
    <div
      role="tablist"
      aria-label="business type"
      className="flex items-center gap-4 font-mono text-xs"
    >
      {TRACES.map((t, i) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={i === tabIndex}
          onClick={() => {
            setTabIndex(i);
            setCycle((c) => c + 1);
          }}
          className={cn(
            "cursor-pointer rounded-[4px] underline-offset-4 transition-colors",
            i === tabIndex
              ? "text-zinc-950 underline"
              : "text-zinc-400 hover:text-zinc-600",
            focusRing,
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  const replay = (
    <button
      type="button"
      onClick={() => setCycle((c) => c + 1)}
      aria-label="replay trace"
      className={cn(
        "cursor-pointer rounded-[4px] font-mono text-xs text-zinc-400 transition-colors hover:text-zinc-900",
        focusRing,
      )}
    >
      replay ↺
    </button>
  );

  const commonProps = {
    title: "agent — booking via MCP",
    ariaLabel: "example agent booking trace",
    action: replay,
    tabs,
    className: "mx-auto max-w-xl",
  };

  if (reduced) {
    return (
      <Terminal sequence={false} {...commonProps}>
        {active.lines.map(([text, isAgent, strong], i) => (
          <div
            key={i}
            className={cn(
              "text-sm tracking-tight",
              isAgent ? "text-[var(--agent)]" : "text-zinc-600",
              strong && "font-medium",
            )}
          >
            {text}
          </div>
        ))}
      </Terminal>
    );
  }

  return (
    <Terminal key={`${active.id}-${cycle}`} startOnView={false} {...commonProps}>
      {active.lines.map(([text, isAgent, strong], i) =>
        isAgent ? (
          <AnimatedSpan
            key={i}
            className={cn("text-[var(--agent)]", strong && "font-medium")}
          >
            {text}
          </AnimatedSpan>
        ) : (
          <TypingAnimation
            key={i}
            duration={22}
            className="text-zinc-600"
            startOnView={false}
            caret
          >
            {text}
          </TypingAnimation>
        ),
      )}
    </Terminal>
  );
}

export default function Landing() {
  const [stats, setStats] = useState<{
    agentQueries: number;
    businessesCreated: number;
  } | null>(null);
  const [email, setEmail] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<typeof stats>("/api/stats").then(setStats).catch(() => {});
  }, []);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api("/api/waitlist", {
        method: "POST",
        body: JSON.stringify({ email, source: "landing" }),
      });
      setJoined(true);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <main className="min-h-screen scroll-smooth bg-white text-zinc-950">
      <Nav>
        <a
          href="/llms.txt"
          className={cn(
            "hidden font-mono text-xs text-zinc-500 transition-colors hover:text-zinc-900 sm:inline",
            focusRing,
          )}
        >
          For agents → /llms.txt
        </a>
        <a href="#waitlist" className={inkButton}>
          Join waitlist
        </a>
      </Nav>

      {/* Hero */}
      <section className="border-b border-[var(--line)]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 md:grid-cols-2">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
              Agent-ready bookings
            </p>
            <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.03em] sm:text-5xl md:text-6xl">
              AI agents are already booking appointments.
              <span className="mt-2 block text-balance text-zinc-400">
                Can they book&nbsp;yours?
              </span>
            </h1>
            <p className="mt-6 max-w-md text-zinc-600">
              Give your business an AI-readable front door in 2 minutes — watch
              an agent find and book a free slot, live.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link to="/demo" className={inkButton}>
                Test it on your business →
              </Link>
              <a
                href="#how"
                className={cn(
                  "rounded-[10px] px-1 text-sm font-medium text-zinc-600 underline-offset-4 transition-colors hover:text-zinc-900 hover:underline",
                  focusRing,
                )}
              >
                See how it works
              </a>
            </div>
          </Reveal>

          <div className="relative min-w-0">
            <DotPattern
              width={18}
              height={18}
              cr={1}
              className="text-zinc-300 [mask-image:radial-gradient(360px_circle_at_center,white,transparent)]"
            />
            <div className="relative min-w-0">
              <BookingTrace />
              <p className="mx-auto mt-4 max-w-xl px-1 text-center font-mono text-xs text-zinc-500">
                this is what your business looks like to an agent —{" "}
                <Link
                  to="/demo"
                  className={cn(
                    "cursor-pointer text-zinc-900 underline underline-offset-4 hover:text-zinc-600",
                    focusRing,
                  )}
                >
                  create yours →
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Evidence strip */}
      <section className="border-b border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <Reveal>
            <h2 className="text-balance font-mono text-xs uppercase tracking-widest text-zinc-500">
              This is already happening
            </h2>
          </Reveal>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {EVIDENCE.map((e, i) => (
              <Reveal key={e.title} delay={0.05 * i}>
                <a
                  href={e.href}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    "group flex h-full cursor-pointer flex-col rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5 transition duration-150 hover:-translate-y-px hover:border-zinc-300",
                    focusRing,
                  )}
                >
                  <h3 className="flex items-start justify-between gap-2 text-[15px] font-medium text-zinc-900">
                    {e.title}
                    <span
                      className="text-zinc-400 transition-colors group-hover:text-zinc-600"
                      aria-hidden="true"
                    >
                      ↗
                    </span>
                  </h3>
                  <p className="mt-2 text-sm text-zinc-600">{e.body}</p>
                  <span className="mt-4 font-mono text-xs text-zinc-400">
                    {e.source} ↗
                  </span>
                </a>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20 border-b border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <Reveal>
            <h2 className="text-balance text-3xl font-semibold tracking-[-0.03em]">
              How the demo works
            </h2>
          </Reveal>
          <div className="mt-10 grid gap-8 sm:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <Reveal key={title} delay={0.05 * i}>
                <div className="flex flex-col">
                  <span className="font-mono text-sm text-zinc-400">
                    0{i + 1}
                  </span>
                  <h3 className="mt-3 font-medium text-zinc-900">{title}</h3>
                  <p className="mt-2 text-sm text-zinc-600">
                    {body}
                    {i === STEPS.length - 1 && (
                      <>
                        {" "}
                        <Link
                          to="/demo"
                          className={cn(
                            "cursor-pointer font-medium text-zinc-900 underline underline-offset-4 hover:text-zinc-600",
                            focusRing,
                          )}
                        >
                          Run the demo →
                        </Link>
                      </>
                    )}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Professions marquee */}
      <section className="border-b border-[var(--line)] bg-[var(--surface)] py-6">
        <div className="relative">
          <Marquee pauseOnHover className="[--duration:60s]">
            {TEMPLATES.map((t) => (
              <Link
                key={t.id}
                to={`/demo?template=${t.id}`}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-[var(--line)] bg-white px-4 py-2 font-mono text-sm text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-900",
                  focusRing,
                )}
              >
                <span aria-hidden="true">{t.emoji}</span>
                {t.label}
              </Link>
            ))}
          </Marquee>
          <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[var(--surface)] to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[var(--surface)] to-transparent" />
        </div>
      </section>

      {/* Live stats — gated: only shown once there is real momentum. */}
      {stats && stats.agentQueries >= 50 && (
        <section className="border-b border-[var(--line)]">
          <div className="mx-auto max-w-6xl px-6 py-16 text-center">
            <Reveal>
              <p className="mx-auto max-w-2xl text-balance text-2xl leading-snug text-zinc-500 sm:text-3xl">
                <span className="whitespace-nowrap">
                  <NumberTicker
                    value={stats.agentQueries}
                    className="font-mono font-semibold text-[var(--agent)]"
                  />{" "}
                  agent queries
                </span>{" "}
                served across{" "}
                <span className="whitespace-nowrap">
                  <NumberTicker
                    value={stats.businessesCreated}
                    className="font-mono font-semibold text-[var(--agent)]"
                  />{" "}
                  demo businesses
                </span>
              </p>
            </Reveal>
          </div>
        </section>
      )}

      {/* Waitlist */}
      <section id="waitlist" className="scroll-mt-20 border-b border-[var(--line)]">
        <div className="mx-auto max-w-xl px-6 py-20 text-center">
          <Reveal>
            <h2 className="text-balance text-3xl font-semibold tracking-[-0.03em]">
              Want this for your real business?
            </h2>
            <p className="mt-3 text-zinc-500">
              Join the waitlist — we'll onboard early businesses personally.
            </p>
            {joined ? (
              <p className="mt-8 inline-flex items-center gap-2 rounded-[10px] bg-emerald-50 px-4 py-3 text-sm text-[var(--agent)]">
                <span aria-hidden="true">✓</span>
                You're on the list. We'll be in touch.
              </p>
            ) : (
              <>
                <form
                  onSubmit={join}
                  className="mt-8 flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@yourbusiness.com"
                    className={cn(
                      "h-12 flex-1 rounded-[10px] border border-[var(--line)] bg-white px-4 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900",
                    )}
                  />
                  <button type="submit" className={cn(inkButton, "h-12 py-0")}>
                    Join
                  </button>
                </form>
                <p className="mt-3 text-xs text-zinc-400">
                  No spam — a couple of updates as we onboard early businesses.
                </p>
              </>
            )}
            {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
          </Reveal>
        </div>
      </section>

      {/* Footer */}
      <footer>
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-10 text-sm text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <Wordmark />
            <span>Demo businesses expire after 7 days.</span>
          </div>
          <div className="flex items-center gap-5 font-mono">
            <a
              href="/llms.txt"
              className={cn("transition-colors hover:text-zinc-900", focusRing)}
            >
              /llms.txt
            </a>
            <a
              href="/mcp"
              className={cn("transition-colors hover:text-zinc-900", focusRing)}
            >
              /mcp
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
