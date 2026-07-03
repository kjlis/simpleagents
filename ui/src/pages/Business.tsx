import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAgent } from "agents/react";
import type { AgentActivityEvent, BusinessState } from "../../../src/types";
import AgentChat from "../components/AgentChat";
import CalendarView from "../components/CalendarView";
import ConnectPanel from "../components/ConnectPanel";

export default function Business() {
  const { slug } = useParams<{ slug: string }>();
  const [state, setState] = useState<BusinessState | null>(null);
  const [activity, setActivity] = useState<AgentActivityEvent | null>(null);
  const activityTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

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
            <AgentChat slug={slug!} services={state.profile.services} />
            <ConnectPanel slug={slug!} />
          </div>
        </div>
      </div>
    </main>
  );
}
