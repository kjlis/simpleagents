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

const EVIDENCE = [
  {
    title: "Google AI Mode books appointments",
    body: "Google's AI Mode already books beauty appointments and event tickets through partners like Booksy and Vagaro.",
    href: "https://techcrunch.com/2025/11/04/googles-ai-mode-gets-new-agentic-capabilities-to-help-book-event-tickets-and-beauty-appointments/",
  },
  {
    title: "ChatGPT acts on the web",
    body: "ChatGPT agent browses, fills forms, and completes bookings on real websites on users' behalf.",
    href: "https://openai.com/index/introducing-chatgpt-agent/",
  },
  {
    title: "Personal agents are going mainstream",
    body: "OpenAI's Operator books restaurants and orders groceries. Anthropic's Claude connects to businesses over MCP.",
    href: "https://venturebeat.com/ai/meet-openais-operator-an-ai-agent-that-uses-the-web-to-book-you-dinner-reservations-order-tickets-compile-grocery-lists-and-more",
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

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 focus-visible:ring-offset-white";
const inkButton = cn(
  "inline-flex items-center justify-center rounded-[10px] bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800",
  focusRing,
);

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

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

const TRACE: [string, string, boolean][] = [
  ["▸ connecting to simpleagents.io/mcp/iron-oak-barbers", "", false],
  ["✓ 4 tools discovered", "agent", false],
  ['▸ check_availability { serviceId: "haircut", from: "2026-07-04" }', "", false],
  ["✓ 5 free slots found", "agent", false],
  ['▸ book_appointment { start: "2026-07-04T14:00" }', "", false],
  ["✓ booked — Haircut, Fri 2:00 PM, $28", "agent", true],
];

function BookingTrace() {
  const reduced = usePrefersReducedMotion();
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setCycle((c) => c + 1), 9000);
    return () => clearInterval(id);
  }, [reduced]);

  if (reduced) {
    return (
      <Terminal sequence={false} className="mx-auto">
        {TRACE.map(([text, kind, strong], i) => (
          <div
            key={i}
            className={cn(
              "text-sm tracking-tight",
              kind === "agent" ? "text-[var(--agent)]" : "text-zinc-600",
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
    <Terminal key={cycle} startOnView={false} className="mx-auto">
      {TRACE.map(([text, kind, strong], i) =>
        kind === "agent" ? (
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
          >
            {text}
          </TypingAnimation>
        ),
      )}
    </Terminal>
  );
}

const Wordmark = () => (
  <span className="inline-flex items-center gap-1.5 font-semibold tracking-tight text-zinc-950">
    <span className="text-[var(--agent)]" aria-hidden="true">
      ▪
    </span>
    Simple Agents
  </span>
);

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
      {/* Nav */}
      <header className="sticky top-0 z-50 border-b border-[var(--line)] bg-white/80 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link to="/" className={cn("rounded-[10px]", focusRing)}>
            <Wordmark />
          </Link>
          <div className="flex items-center gap-5">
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
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="border-b border-[var(--line)]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 md:grid-cols-2 md:py-24">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
              Agent-ready bookings
            </p>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.05] tracking-[-0.03em] sm:text-5xl md:text-6xl">
              AI agents are already booking appointments.
              <span className="mt-2 block text-zinc-400">
                Can they book yours?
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
              className="text-zinc-200 [mask-image:radial-gradient(320px_circle_at_center,white,transparent)]"
            />
            <div className="relative min-w-0">
              <BookingTrace />
            </div>
          </div>
        </div>
      </section>

      {/* Evidence strip */}
      <section className="border-b border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
          <Reveal>
            <h2 className="font-mono text-xs uppercase tracking-widest text-zinc-500">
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
                    "group flex h-full flex-col rounded-[10px] border border-[var(--line)] bg-[var(--surface)] p-5 transition-colors hover:border-zinc-300",
                    focusRing,
                  )}
                >
                  <h3 className="flex items-start justify-between gap-2 font-medium text-zinc-900">
                    {e.title}
                    <span
                      className="text-zinc-400 transition-colors group-hover:text-zinc-600"
                      aria-hidden="true"
                    >
                      ↗
                    </span>
                  </h3>
                  <p className="mt-2 text-sm text-zinc-600">{e.body}</p>
                </a>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20 border-b border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
          <Reveal>
            <h2 className="text-3xl font-semibold tracking-[-0.03em]">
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
                  <p className="mt-2 text-sm text-zinc-600">{body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Professions marquee */}
      <section className="border-b border-[var(--line)] bg-[var(--surface)] py-6">
        <Marquee pauseOnHover className="[--duration:60s]">
          {TEMPLATES.map((t) => (
            <Link
              key={t.id}
              to={`/demo?template=${t.id}`}
              className={cn(
                "flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-white px-4 py-2 font-mono text-sm text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-900",
                focusRing,
              )}
            >
              <span aria-hidden="true">{t.emoji}</span>
              {t.label}
            </Link>
          ))}
        </Marquee>
      </section>

      {/* Live stats */}
      {stats && stats.agentQueries > 0 && (
        <section className="border-b border-[var(--line)]">
          <div className="mx-auto max-w-6xl px-6 py-20 text-center md:py-24">
            <Reveal>
              <p className="mx-auto max-w-2xl text-2xl leading-snug text-zinc-500 sm:text-3xl">
                <NumberTicker
                  value={stats.agentQueries}
                  className="font-mono font-semibold text-[var(--agent)]"
                />{" "}
                agent queries served across{" "}
                <NumberTicker
                  value={stats.businessesCreated}
                  className="font-mono font-semibold text-[var(--agent)]"
                />{" "}
                demo businesses
              </p>
            </Reveal>
          </div>
        </section>
      )}

      {/* Waitlist */}
      <section id="waitlist" className="scroll-mt-20 border-b border-[var(--line)]">
        <div className="mx-auto max-w-xl px-6 py-20 text-center md:py-24">
          <Reveal>
            <h2 className="text-3xl font-semibold tracking-[-0.03em]">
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
                    "flex-1 rounded-[10px] border border-[var(--line)] bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:border-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900",
                  )}
                />
                <button type="submit" className={inkButton}>
                  Join
                </button>
              </form>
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
