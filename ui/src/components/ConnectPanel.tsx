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
          <p>
            Give your agent the <b>skill file</b> below, or just the llms.txt URL — it documents the REST API and booking flow.{" "}
            Agents can also discover other businesses on the platform via the MCP server at <code>{origin}/mcp</code>.
          </p>
        )}
      </div>
      <button onClick={download} className="mt-4 rounded-xl border border-emerald-500/40 px-4 py-2 text-sm text-emerald-300 hover:bg-emerald-500/10">
        ⬇ Download agent skill file
      </button>
    </div>
  );
}
