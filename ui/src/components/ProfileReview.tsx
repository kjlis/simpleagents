import { useState } from "react";
import type { BusinessProfile } from "../../../src/types";

export default function ProfileReview({ profile: initial, onConfirm, busy }:
  { profile: BusinessProfile; onConfirm: (p: BusinessProfile) => void; busy: boolean }) {
  const [profile, setProfile] = useState(initial);
  const setService = (i: number, patch: Partial<BusinessProfile["services"][0]>) =>
    setProfile((p) => ({ ...p, services: p.services.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
      <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })}
             className="w-full bg-transparent text-xl font-bold" />
      <textarea value={profile.description} onChange={(e) => setProfile({ ...profile, description: e.target.value })}
                className="mt-2 w-full rounded bg-slate-800 p-2 text-sm text-slate-300" rows={2} />
      <table className="mt-4 w-full text-sm">
        <thead><tr className="text-left text-slate-500"><th>Service</th><th>Minutes</th><th>Price</th><th /></tr></thead>
        <tbody>
          {profile.services.map((s, i) => (
            <tr key={s.id}>
              <td><input value={s.name} onChange={(e) => setService(i, { name: e.target.value })} className="w-full bg-transparent py-1" /></td>
              <td><input type="number" value={s.durationMinutes} onChange={(e) => { const v = parseInt(e.target.value, 10); setService(i, { durationMinutes: Number.isInteger(v) && v > 0 ? v : s.durationMinutes }); }} className="w-20 bg-transparent py-1" /></td>
              <td><input value={s.price} onChange={(e) => setService(i, { price: e.target.value })} className="w-24 bg-transparent py-1" /></td>
              <td>{profile.services.length > 1 && (
                <button onClick={() => setProfile((p) => ({ ...p, services: p.services.filter((_, j) => j !== i) }))}
                        className="text-slate-500 hover:text-red-400">✕</button>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-500">
        Hours: {Object.entries(profile.hours).map(([d, h]) => `${d} ${h ? `${h.open}-${h.close}` : "closed"}`).join(" · ")}
      </p>
      <p className="mt-4 text-sm text-emerald-400">
        We'll add your business hours and some sample bookings so you can watch an agent hunt for a free slot.
      </p>
      <button disabled={busy} onClick={() => onConfirm(profile)}
              className="mt-4 w-full rounded-xl bg-emerald-500 py-3 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50">
        {busy ? "Provisioning…" : "Create my agent-ready business"}
      </button>
    </div>
  );
}
