import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { TEMPLATES } from "../../../src/templates";
import type { BusinessProfile } from "../../../src/types";
import { api } from "../lib/api";
import ProfileReview from "../components/ProfileReview";

// Leave empty to skip Turnstile widget; server skips verification when secret is unset.
const TURNSTILE_SITE_KEY = "";

type Path = "pick" | "chat" | "review";
type ChatMsg = { role: "user" | "assistant"; content: string };

export default function Wizard() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [path, setPath] = useState<Path>("pick");
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  // Which wizard path produced the reviewed profile — sent as `source` so the
  // business_created event meta can distinguish pdf vs chat provisioning.
  const [profileSource, setProfileSource] = useState<"pdf" | "chat" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chat, setChat] = useState<ChatMsg[]>([{ role: "assistant", content: "Tell me about your business — what do you do?" }]);
  const [chatInput, setChatInput] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const ranRef = useRef(false);

  // Render the Turnstile widget only when a site key is configured; the
  // server skips verification when TURNSTILE_SECRET is unset, so an empty
  // key here keeps local dev fully functional.
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !turnstileRef.current) return;
    const w = window as unknown as {
      turnstile?: { render: (el: HTMLElement, opts: { sitekey: string; callback: (t: string) => void }) => void };
      __onTurnstileLoad?: () => void;
    };
    const render = () => {
      if (turnstileRef.current && w.turnstile) {
        w.turnstile.render(turnstileRef.current, { sitekey: TURNSTILE_SITE_KEY, callback: setTurnstileToken });
      }
    };
    if (w.turnstile) { render(); return; }
    w.__onTurnstileLoad = render;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__onTurnstileLoad";
    script.async = true;
    document.head.appendChild(script);
  }, []);

  const provisionTemplate = async (templateId: string) => {
    setBusy(true); setError("");
    try {
      const { slug } = await api<{ slug: string }>("/api/wizard/template", { method: "POST", body: JSON.stringify({ templateId, turnstileToken }) });
      nav(`/b/${slug}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  useEffect(() => {
    const t = params.get("template");
    if (t) {
      if (ranRef.current) return;
      ranRef.current = true;
      void provisionTemplate(t);
    }
  }, []);

  const uploadPdf = async (file: File) => {
    setBusy(true); setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/wizard/pdf", { method: "POST", body: form });
      const body = await res.json() as { profile?: BusinessProfile; error?: string };
      if (!res.ok || !body.profile) throw new Error(body.error ?? "Extraction failed");
      setProfile(body.profile); setProfileSource("pdf"); setPath("review");
    } catch (e) { setError((e as Error).message); } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = ""; // allow re-selecting the same file
    }
  };

  const sendChat = async () => {
    if (!chatInput.trim() || busy) return;
    const inputSnapshot = chatInput;
    const next: ChatMsg[] = [...chat, { role: "user", content: chatInput.trim() }];
    setChat(next); setChatInput(""); setBusy(true); setError("");
    try {
      const body = await api<{ message?: string; profile?: BusinessProfile }>("/api/wizard/chat",
        { method: "POST", body: JSON.stringify({ messages: next.slice(-15) }) });
      if (body.profile) { setProfile(body.profile); setProfileSource("chat"); setPath("review"); }
      else setChat([...next, { role: "assistant", content: body.message ?? "Tell me more." }]);
    } catch (e) {
      setError((e as Error).message);
      setChat(chat); // roll back to pre-send thread
      setChatInput(inputSnapshot);
    } finally { setBusy(false); }
  };

  const provision = async (p: BusinessProfile) => {
    setBusy(true); setError("");
    try {
      const { slug } = await api<{ slug: string }>("/api/wizard/provision", { method: "POST", body: JSON.stringify({ profile: p, source: profileSource ?? undefined, turnstileToken }) });
      nav(`/b/${slug}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-sm text-slate-500 hover:text-slate-300">← Simple Agents</Link>
        <h1 className="mt-4 text-3xl font-bold">Create your demo business</h1>
        <p className="mt-2 text-slate-400">Free, no signup. It lives for 7 days, then vanishes.</p>
        {error && <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
        {TURNSTILE_SITE_KEY && <div ref={turnstileRef} className="mt-4" />}

        {path === "pick" && (
          <div className="mt-8 space-y-8">
            <div>
              <h2 className="font-semibold text-slate-300">Fastest: start from a template</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {TEMPLATES.map((t) => (
                  <button key={t.id} disabled={busy} onClick={() => provisionTemplate(t.id)}
                          className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-center hover:border-emerald-500/50 disabled:opacity-50">
                    <div className="text-2xl">{t.emoji}</div>
                    <div className="mt-1 text-xs">{t.label}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <button onClick={() => fileRef.current?.click()} disabled={busy}
                      className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-left hover:border-emerald-500/50 disabled:opacity-50">
                <h2 className="font-semibold">📄 Upload your price list (PDF)</h2>
                <p className="mt-1 text-sm text-slate-400">{busy ? "Reading your PDF…" : "We'll turn it into a bookable service catalog."}</p>
              </button>
              <input ref={fileRef} type="file" accept="application/pdf" className="hidden"
                     onChange={(e) => e.target.files?.[0] && uploadPdf(e.target.files[0])} />
              <button onClick={() => setPath("chat")} disabled={busy}
                      className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-left hover:border-emerald-500/50">
                <h2 className="font-semibold">💬 Describe it in chat</h2>
                <p className="mt-1 text-sm text-slate-400">Answer a few questions, we'll do the rest.</p>
              </button>
            </div>
          </div>
        )}

        {path === "chat" && (
          <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {chat.map((m, i) => (
                <p key={i} className={m.role === "user" ? "text-right" : ""}>
                  <span className={`inline-block max-w-[85%] rounded-xl px-4 py-2 text-sm ${m.role === "user" ? "bg-emerald-500/20" : "bg-slate-800"}`}>{m.content}</span>
                </p>
              ))}
              {busy && <p className="text-sm text-slate-500">Thinking…</p>}
            </div>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void sendChat(); }}>
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="e.g. I run a small nail studio…"
                     className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm" />
              <button disabled={busy} className="rounded-xl bg-emerald-500 px-5 py-2 font-semibold text-slate-950 disabled:opacity-50">Send</button>
            </form>
          </div>
        )}

        {path === "review" && profile && (
          <div className="mt-8"><ProfileReview profile={profile} onConfirm={provision} busy={busy} /></div>
        )}
      </div>
    </main>
  );
}
