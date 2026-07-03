import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAgent } from "agents/react";
import type { AgentActivityEvent, BusinessState } from "../../../src/types";
import AgentChat from "../components/AgentChat";
import CalendarView from "../components/CalendarView";
import ConnectPanel from "../components/ConnectPanel";
import Nav from "../components/Nav";
import { cn } from "../lib/cn";
import { cardClass } from "../components/ui";
import { usePrefersReducedMotion } from "../lib/useReducedMotion";

export default function Business() {
  const { slug } = useParams<{ slug: string }>();
  const [state, setState] = useState<BusinessState | null>(null);
  const [activity, setActivity] = useState<AgentActivityEvent | null>(null);
  const [bookPulse, setBookPulse] = useState(0);
  const activityTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reduced = usePrefersReducedMotion();

  useEffect(() => () => clearTimeout(activityTimer.current), []);

  useAgent<BusinessState | null>({
    agent: "business-agent",
    name: slug!,
    onStateUpdate: (s) => setState(s),
    onMessage: (msg) => {
      try {
        const evt = JSON.parse(msg.data as string) as AgentActivityEvent;
        if (evt.type === "agent_activity") {
          setActivity(evt);
          if (evt.tool === "book_appointment") setBookPulse((p) => p + 1);
          clearTimeout(activityTimer.current);
          activityTimer.current = setTimeout(() => setActivity(null), 2500);
        }
      } catch { /* non-JSON frames from the SDK are fine to ignore */ }
    },
  });

  if (!state) {
    return (
      <main className="min-h-screen bg-white text-zinc-950">
        <Nav />
        <div className="mx-auto max-w-6xl px-6 py-8" aria-hidden="true">
          <div className="h-9 w-64 animate-pulse rounded-[10px] bg-zinc-100" />
          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <div className="h-96 animate-pulse rounded-[10px] bg-zinc-100 lg:col-span-2" />
            <div className="h-96 animate-pulse rounded-[10px] bg-zinc-100" />
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-8 text-center text-sm text-zinc-500">
          <p>Loading business… (if this hangs, the demo may have expired)</p>
          <Link to="/demo" className="mt-2 inline-block font-medium text-zinc-950 underline underline-offset-4 hover:text-zinc-700">Create a new one →</Link>
        </div>
      </main>
    );
  }

  const realBookings = state.bookings.filter((b) => !b.seeded);

  return (
    <main className="min-h-screen bg-white text-zinc-950">
      <Nav />
      <div className="mx-auto max-w-6xl px-6 py-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.03em]">{state.profile.name}</h1>
            <p className="mt-1 text-zinc-600">{state.profile.description}</p>
          </div>
          <div
            key={reduced ? undefined : bookPulse}
            style={reduced || bookPulse === 0 ? undefined : { animation: "bump 300ms ease" }}
            className={cn(cardClass, "px-4 py-2 text-right")}
          >
            <p className="font-mono text-2xl font-semibold text-emerald-600">{state.queryCount}</p>
            <p className="text-xs text-zinc-500">agent queries so far</p>
          </div>
        </header>
        <p className="mt-2 text-xs text-zinc-500">
          Demo business — expires {state.expiresAt.slice(0, 10)}. Gray blocks are sample bookings we added; green ones are real agent bookings.
        </p>

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <CalendarView state={state} activity={activity} />
            {realBookings.length > 0 && (
              <div className={cn(cardClass, "p-4")}>
                <h2 className="font-medium text-zinc-900">Agent bookings</h2>
                <ul className="mt-2 space-y-1 font-mono text-sm text-zinc-600">
                  {realBookings.map((b) => (
                    <li key={b.id}><span className="text-emerald-600">★</span> {b.serviceName} — {b.start.replace("T", " ")} — {b.customerName}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="space-y-6">
            <AgentChat slug={slug!} services={state.profile.services} />
            <ConnectPanel slug={slug!} />
          </div>
        </div>
      </div>
    </main>
  );
}
