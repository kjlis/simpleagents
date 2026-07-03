import { cn } from "../lib/cn";

// Shared style primitives for the minimalist design system (see Task 21).
// Kept as plain className strings rather than components — the visual
// vocabulary is small enough that a component library would be overkill.

export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 focus-visible:ring-offset-white";

export const inkButton = cn(
  "inline-flex cursor-pointer items-center justify-center rounded-[10px] bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:pointer-events-none disabled:opacity-50",
  focusRing,
);

export const outlineButton = cn(
  "inline-flex cursor-pointer items-center justify-center rounded-[10px] border border-[var(--line)] px-5 py-3 text-sm font-medium text-zinc-600 transition-colors hover:border-zinc-400 hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-50",
  focusRing,
);

export const inputClass = cn(
  "w-full rounded-[10px] border border-[var(--line)] bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus-visible:border-zinc-900",
  focusRing,
);

export const cardClass = "rounded-[10px] border border-[var(--line)] bg-white";
