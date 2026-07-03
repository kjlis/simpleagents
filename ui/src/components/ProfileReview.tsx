import { useState } from "react";
import type { BusinessProfile } from "../../../src/types";
import { cn } from "../lib/cn";
import { cardClass, focusRing, inkButton } from "./ui";

const editableField = cn(
  "-mx-1 rounded-[6px] bg-transparent px-1 transition-colors focus:bg-zinc-50",
  focusRing,
);

export default function ProfileReview({ profile: initial, onConfirm, busy }:
  { profile: BusinessProfile; onConfirm: (p: BusinessProfile) => void; busy: boolean }) {
  const [profile, setProfile] = useState(initial);
  const setService = (i: number, patch: Partial<BusinessProfile["services"][0]>) =>
    setProfile((p) => ({ ...p, services: p.services.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  return (
    <div className={cn(cardClass, "p-6")}>
      <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })}
             className={cn(editableField, "w-full text-xl font-semibold tracking-[-0.03em] text-zinc-950")} />
      <textarea value={profile.description} onChange={(e) => setProfile({ ...profile, description: e.target.value })}
                className={cn(editableField, "mt-2 w-full text-sm text-zinc-600")} rows={2} />
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-left font-mono text-xs uppercase text-zinc-500">
            <th className="font-medium">Service</th>
            <th className="font-medium">Minutes</th>
            <th className="font-medium">Price</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {profile.services.map((s, i) => (
            <tr key={s.id}>
              <td><input value={s.name} onChange={(e) => setService(i, { name: e.target.value })} className={cn(editableField, "w-full py-1 text-zinc-900")} /></td>
              <td><input type="number" value={s.durationMinutes} onChange={(e) => { const v = parseInt(e.target.value, 10); setService(i, { durationMinutes: Number.isInteger(v) && v > 0 ? v : s.durationMinutes }); }} className={cn(editableField, "w-20 py-1 font-mono text-zinc-900")} /></td>
              <td><input value={s.price} onChange={(e) => setService(i, { price: e.target.value })} className={cn(editableField, "w-24 py-1 font-mono text-zinc-900")} /></td>
              <td>{profile.services.length > 1 && (
                <button onClick={() => setProfile((p) => ({ ...p, services: p.services.filter((_, j) => j !== i) }))}
                        className={cn("text-zinc-400 hover:text-red-600", focusRing)}>✕</button>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-zinc-500">
        Hours: {Object.entries(profile.hours).map(([d, h]) => `${d} ${h ? `${h.open}-${h.close}` : "closed"}`).join(" · ")}
      </p>
      <p className="mt-4 text-sm text-zinc-600">
        <span className="text-emerald-600" aria-hidden="true">▪</span>{" "}
        We'll add your business hours and some sample bookings so you can watch an agent hunt for a free slot.
      </p>
      <button disabled={busy} onClick={() => onConfirm(profile)}
              className={cn(inkButton, "mt-4 w-full")}>
        {busy ? "Provisioning…" : "Create my agent-ready business"}
      </button>
    </div>
  );
}
