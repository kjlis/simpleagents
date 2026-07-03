import { useState } from "react";
import { cn } from "../lib/cn";
import { cardClass, focusRing, outlineButton } from "./ui";

function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-xs text-zinc-500">{label}</span>
      <code className="flex-1 overflow-x-auto rounded-[6px] bg-zinc-50 px-2 py-1 font-mono text-xs text-zinc-800">{value}</code>
      <button aria-label={copied ? `${label} copied` : `Copy ${label}`}
              onClick={() => { void navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className={cn("cursor-pointer text-xs transition-colors", copied ? "text-emerald-600" : "text-zinc-400 hover:text-zinc-900", focusRing)}>{copied ? "✓" : "copy"}</button>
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
    <div className={cn(cardClass, "p-6")}>
      <h2 className="font-semibold text-zinc-950">Connect your own AI agent</h2>
      <p className="mt-1 text-sm text-zinc-600">This is the real test — point your assistant at this business and ask it to book something.</p>
      <div className="mt-4 space-y-2">
        <Copyable label="MCP server" value={mcpUrl} />
        <Copyable label="REST API" value={restBase} />
        <Copyable label="llms.txt" value={`${origin}/b/${slug}/llms.txt`} />
      </div>
      <div className="mt-4 flex gap-4 border-b border-[var(--line)]">
        {(["claude", "chatgpt", "any"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
                  className={cn(
                    "-mb-px cursor-pointer border-b-2 px-1 pb-2 text-sm transition-colors",
                    tab === t ? "border-zinc-950 text-zinc-950 font-medium" : "border-transparent text-zinc-500 hover:text-zinc-800",
                    focusRing,
                  )}>
            {t === "claude" ? "Claude" : t === "chatgpt" ? "ChatGPT" : "Any agent"}
          </button>
        ))}
      </div>
      <div className="mt-3 rounded-[10px] bg-[var(--surface)] p-4 text-sm text-zinc-700">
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
            Agents can also discover other businesses on the platform via the MCP server at <code className="font-mono">{origin}/mcp</code>.
          </p>
        )}
      </div>
      <button onClick={download} className={cn(outlineButton, "mt-4 w-full py-2 text-sm")}>
        ⬇ Download agent skill file
      </button>
    </div>
  );
}
