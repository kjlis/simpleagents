import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { TEMPLATES } from "../../../src/templates";
import type { BusinessProfile } from "../../../src/types";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import Nav from "../components/Nav";
import ProfileReview from "../components/ProfileReview";
import TurnstileWidget, { type TurnstileHandle } from "../components/TurnstileWidget";
import { cardClass, focusRing, inkButton, inputClass } from "../components/ui";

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
  // undefined = /api/config hasn't resolved yet; null = Turnstile disabled;
  // string = site key to render the widget with.
  const [siteKey, setSiteKey] = useState<string | null | undefined>(undefined);
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(undefined);
  // Set instead of provisioning immediately once Turnstile is enabled: the
  // user must complete the widget and press Create in the confirm card.
  const [pendingTemplate, setPendingTemplate] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const turnstileHandleRef = useRef<TurnstileHandle>(null);
  const ranRef = useRef(false);

  useEffect(() => {
    api<{ turnstileSiteKey: string | null }>("/api/config")
      .then((c) => setSiteKey(c.turnstileSiteKey))
      .catch(() => setSiteKey(null)); // fail open like the server does when unconfigured
  }, []);

  const resetTurnstile = () => {
    turnstileHandleRef.current?.reset();
    setTurnstileToken(undefined);
  };

  const provisionTemplate = async (templateId: string, token?: string) => {
    setBusy(true); setError("");
    try {
      const { slug } = await api<{ slug: string }>("/api/wizard/template", { method: "POST", body: JSON.stringify({ templateId, turnstileToken: token }) });
      nav(`/b/${slug}`);
    } catch (e) {
      setError((e as Error).message); setBusy(false);
      if (siteKey) resetTurnstile(); // tokens are single-use — let the user retry
    }
  };

  const handleTemplateClick = (templateId: string) => {
    if (siteKey) { setPendingTemplate(templateId); return; }
    void provisionTemplate(templateId);
  };

  // Deep-link (?template=) auto-provisioning waits for /api/config to
  // resolve so it knows whether to provision immediately (no Turnstile) or
  // stage a confirm card (Turnstile enabled). The ranRef guard still applies
  // once siteKey is known, so React StrictMode's double-invoke never
  // provisions twice or sets pendingTemplate twice.
  useEffect(() => {
    if (siteKey === undefined) return;
    const t = params.get("template");
    if (!t) return;
    if (ranRef.current) return;
    ranRef.current = true;
    if (siteKey) setPendingTemplate(t);
    else void provisionTemplate(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);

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
    } catch (e) {
      setError((e as Error).message); setBusy(false);
      if (siteKey) resetTurnstile();
    }
  };

  const pendingTemplateDef = pendingTemplate ? TEMPLATES.find((t) => t.id === pendingTemplate) : undefined;

  const handleReviewConfirm = (p: BusinessProfile) => {
    if (siteKey && !turnstileToken) {
      setError("Please complete the verification widget above, then try again.");
      return;
    }
    void provision(p);
  };

  return (
    <main className="min-h-screen bg-white text-zinc-950">
      <Nav />
      <div className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-[-0.03em]">Create your demo business</h1>
        <p className="mt-2 text-zinc-600">Free, no signup. It lives for 7 days, then vanishes.</p>
        {error && (
          <p className="mt-4 rounded-[10px] border border-red-200 bg-red-50 p-3 text-sm text-red-600">{error}</p>
        )}

        {path === "pick" && pendingTemplateDef && siteKey && (
          <div className={cn(cardClass, "mt-8 bg-[var(--surface)] p-6")}>
            <h2 className="font-medium text-zinc-900">Create {pendingTemplateDef.label} demo business</h2>
            <p className="mt-1 text-sm text-zinc-600">Quick human check, then we'll spin it up.</p>
            <div className="mt-4 flex justify-center">
              <TurnstileWidget ref={turnstileHandleRef} siteKey={siteKey} onToken={setTurnstileToken} />
            </div>
            <div className="mt-4 flex gap-2">
              <button disabled={busy || !turnstileToken}
                      onClick={() => void provisionTemplate(pendingTemplate!, turnstileToken)}
                      className={inkButton}>
                {busy ? "Provisioning…" : `Create ${pendingTemplateDef.label} demo business`}
              </button>
              <button disabled={busy} onClick={() => { setPendingTemplate(null); setTurnstileToken(undefined); }}
                      className={cn("rounded-[10px] px-5 py-3 text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900", focusRing)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {path === "pick" && !pendingTemplateDef && (
          <div className="mt-8 space-y-8">
            <div>
              <h2 className="font-medium text-zinc-900">Fastest: start from a template</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {TEMPLATES.map((t) => (
                  <button key={t.id} disabled={busy} onClick={() => handleTemplateClick(t.id)}
                          className={cn(cardClass, "p-4 text-center transition-colors hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50", focusRing)}>
                    <div className="text-2xl">{t.emoji}</div>
                    <div className="mt-1 text-xs text-zinc-600">{t.label}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <button onClick={() => fileRef.current?.click()} disabled={busy}
                      className={cn(cardClass, "p-6 text-left transition-colors hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50", focusRing)}>
                <h2 className="font-medium text-zinc-900">📄 Upload your price list (PDF)</h2>
                <p className="mt-1 text-sm text-zinc-600">{busy ? "Reading your PDF…" : "We'll turn it into a bookable service catalog."}</p>
              </button>
              <input ref={fileRef} type="file" accept="application/pdf" className="hidden"
                     onChange={(e) => e.target.files?.[0] && uploadPdf(e.target.files[0])} />
              <button onClick={() => setPath("chat")} disabled={busy}
                      className={cn(cardClass, "p-6 text-left transition-colors hover:border-zinc-400 hover:bg-zinc-50", focusRing)}>
                <h2 className="font-medium text-zinc-900">💬 Describe it in chat</h2>
                <p className="mt-1 text-sm text-zinc-600">Answer a few questions, we'll do the rest.</p>
              </button>
            </div>
          </div>
        )}

        {path === "chat" && (
          <div className={cn(cardClass, "mt-8 p-4")}>
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {chat.map((m, i) => (
                <p key={i} className={m.role === "user" ? "text-right" : ""}>
                  <span className={cn(
                    "inline-block max-w-[85%] rounded-[10px] px-4 py-2 text-sm",
                    m.role === "user" ? "bg-zinc-950 text-white" : "bg-zinc-100 text-zinc-900",
                  )}>{m.content}</span>
                </p>
              ))}
              {busy && <p className="text-sm text-zinc-500">Thinking…</p>}
            </div>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void sendChat(); }}>
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="e.g. I run a small nail studio…"
                     className={cn(inputClass, "flex-1 py-2")} />
              <button disabled={busy} className={inkButton}>Send</button>
            </form>
          </div>
        )}

        {path === "review" && profile && (
          <div className="mt-8 space-y-4">
            {siteKey && (
              <div className={cn(cardClass, "p-4")}>
                <p className="text-sm text-zinc-600">Quick human check before we provision your business.</p>
                <div className="mt-3 flex justify-center">
                  <TurnstileWidget ref={turnstileHandleRef} siteKey={siteKey} onToken={setTurnstileToken} />
                </div>
              </div>
            )}
            <ProfileReview profile={profile} onConfirm={handleReviewConfirm} busy={busy} />
          </div>
        )}
      </div>
    </main>
  );
}
