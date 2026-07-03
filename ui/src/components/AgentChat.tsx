import { useRef, useState } from "react";
import type { Service } from "../../../src/types";
import { readSse } from "../lib/api";
import { cn } from "../lib/cn";
import { cardClass, focusRing, inkButton, inputClass } from "./ui";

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
  const sendingRef = useRef(false);
  const sentCount = useRef(0);
  const push = (e: Entry) => setEntries((prev) => [...prev, e]);

  const send = async (text: string) => {
    if (sendingRef.current || busy || !text.trim() || sentCount.current >= 6) return;
    sendingRef.current = true;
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
      await readSse(res, (evt: unknown) => {
        const e = evt as { type: string; content?: string; tool?: string; args?: Record<string, unknown>; ok?: boolean; summary?: string; error?: string };
        if (e.type === "assistant") push({ kind: "assistant", text: e.content ?? "" });
        if (e.type === "tool_call") push({ kind: "tool_call", tool: e.tool ?? "", args: e.args ?? {} });
        if (e.type === "tool_result") push({ kind: "tool_result", tool: e.tool ?? "", ok: e.ok ?? false, summary: e.summary ?? "" });
        if (e.type === "error") push({ kind: "error", text: e.error ?? "unknown error" });
      });
    } catch {
      push({ kind: "error", text: "The demo agent hit a snag — try again." });
    } finally { setBusy(false); sendingRef.current = false; }
  };

  const limitReached = sentCount.current >= 6;

  return (
    <div className={cn(cardClass, "overflow-hidden")}>
      <div className="flex items-center gap-x-2 border-b border-[var(--line)] bg-zinc-100 px-4 py-3">
        <div className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
        <div className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
        <div className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
        <span className="ml-2 font-mono text-xs text-zinc-500">agent — live</span>
      </div>
      <div className="p-4">
      <h2 className="flex items-center gap-1.5 font-medium text-zinc-900">
        <span className="text-emerald-600" aria-hidden="true">▪</span>
        Watch an agent book this business
      </h2>
      <p className="mt-1 text-xs text-zinc-500">A live AI assistant using this business's real MCP tools.</p>
      <div className="mt-3 max-h-80 space-y-2 overflow-y-auto text-sm" aria-live="polite">
        {entries.map((e, i) => {
          if (e.kind === "user") return <p key={i} className="text-right"><span className="inline-block rounded-[10px] bg-zinc-950 px-3 py-1.5 text-white">{e.text}</span></p>;
          if (e.kind === "assistant") return <p key={i}><span className="inline-block rounded-[10px] bg-zinc-100 px-3 py-1.5 text-zinc-900">{e.text}</span></p>;
          if (e.kind === "tool_call") return (
            <p key={i} className="font-mono text-xs text-zinc-500">⚙ {e.tool} {JSON.stringify(e.args)}</p>);
          if (e.kind === "tool_result") return (
            <p key={i} className={cn("font-mono text-xs", e.ok ? "text-emerald-600" : "text-red-600")}>{e.ok ? "✓" : "✗"} {summarize(e.tool, e.summary)}</p>);
          return <p key={i} className="text-xs text-red-600">{e.text}</p>;
        })}
        {busy && <p className="animate-pulse text-xs text-zinc-400">agent is working…</p>}
      </div>
      {entries.length === 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {services.slice(0, 3).map((s) => (
            <button key={s.id} onClick={() => void send(`Book me a ${s.name.toLowerCase()} tomorrow`)}
                    className={cn("cursor-pointer rounded-full border border-[var(--line)] px-3 py-1 font-mono text-xs text-zinc-600 transition-colors hover:border-zinc-400", focusRing)}>
              Book me a {s.name.toLowerCase()} tomorrow
            </button>
          ))}
        </div>
      )}
      {limitReached ? (
        <p className="mt-3 text-xs text-zinc-500">Demo limit reached — connect your own agent below.</p>
      ) : (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask the agent to book something…"
                 className={cn(inputClass, "flex-1 py-2")} />
          <button disabled={busy} className={cn(inkButton, "px-4 py-2 text-sm")}>Send</button>
        </form>
      )}
      </div>
    </div>
  );
}
