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
