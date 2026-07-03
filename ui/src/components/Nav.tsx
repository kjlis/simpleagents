import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "../lib/cn";
import { focusRing } from "./ui";

export const Wordmark = () => (
  <span className="inline-flex items-center gap-1.5 font-semibold tracking-tight text-zinc-950">
    <span className="text-[var(--agent)]" aria-hidden="true">
      ▪
    </span>
    Simple Agents
  </span>
);

/** Sticky top nav shared by every page — wordmark links home, children render at the right. */
export default function Nav({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-50 border-b border-[var(--line)] bg-white/80 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
        <Link to="/" className={cn("rounded-[10px]", focusRing)}>
          <Wordmark />
        </Link>
        {children && <div className="flex items-center gap-5">{children}</div>}
      </nav>
    </header>
  );
}
