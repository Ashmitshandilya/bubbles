// The Dock: Home, Talk, Log, Me. A pill; Log is the one bright thing. Phase 3 mounts it in the signed-in shell.

import Link from "next/link";
import type { ReactNode } from "react";

export type DockItem = { id: string; label: string; icon: ReactNode; active?: boolean; primary?: boolean } & ({ href: string; onClick?: undefined } | { href?: undefined; onClick: () => void });

const svg = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

/** The four icons, so a screen only supplies routes. Getters, so nothing is built until a screen asks. */
export const DOCK_ICONS = {
  get home() { return svg(<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />); },
  get talk() { return svg(<path d="M5 6h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H11l-4 3v-3H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z" />); },
  get log() { return svg(<path d="M12 5v14M5 12h14" />); },
  get me() { return svg(<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5" /></>); },
} as const;

/** `floating` pins it above the bottom edge (a real screen); the gallery shows it in the flow. */
export function Dock({ items, floating = true }: { items: DockItem[]; floating?: boolean }) {
  return (
    <nav aria-label="Bubbles dock" className={`sc-dock${floating ? " sc-dock--floating" : ""}`}>
      {items.map((it) =>
        it.href !== undefined ? (
          <Link key={it.id} href={it.href} aria-current={it.active ? "page" : undefined} data-primary={it.primary ? "" : undefined} aria-label={it.label}>
            {it.icon}
            <span>{it.label}</span>
          </Link>
        ) : (
          // an action (Log opens a sheet), so it is a button, not a link
          <button key={it.id} type="button" onClick={it.onClick} aria-haspopup="dialog" data-primary={it.primary ? "" : undefined} aria-label={it.label}>
            {it.icon}
            <span>{it.label}</span>
          </button>
        ),
      )}
    </nav>
  );
}
