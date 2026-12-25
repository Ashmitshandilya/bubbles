// Page frame pieces: ScanPage (width and padding), ScanHeader (eyebrow, neon title, one-line lede) and ChapterIndex (01 — 06).

import type { ReactNode } from "react";

export function ScanPage({ children, id, wide = false }: { children: ReactNode; id?: string; wide?: boolean }) {
  return <main id={id} className="mx-auto w-full px-4 pb-24 sm:px-6" style={{ maxWidth: wide ? "72rem" : "44rem" }}>{children}</main>;
}

/** One neon word per screen: pass `neon` on the title that carries it. `dot` adds the single pink dot after it. */
export function ScanHeader({ eyebrow, title, lede, neon = false, dot = false, actions }: { eyebrow?: string; title: string; lede?: string; neon?: boolean; dot?: boolean; actions?: ReactNode }) {
  return (
    <header className="sc-header">
      {eyebrow && <p className="sc-label sc-kick">{eyebrow}</p>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className={`sc-disp sc-title${neon ? " sc-neon" : ""}`}>
          {/* the pink dot stands in for the full stop */}
          {dot ? title.replace(/\.$/, "") : title}
          {dot && <span className="sc-pinkdot" aria-hidden="true" />}
        </h1>
        {actions}
      </div>
      {lede && <p className="sc-lede">{lede}</p>}
    </header>
  );
}

/** "03 — 06": where you are in a story. The dash is drawn, not typed, so no em-dash is in the text. */
export function ChapterIndex({ index, total, label }: { index: number; total: number; label?: string }) {
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    <p className="sc-chapter sc-mono" aria-label={`Part ${index} of ${total}${label ? `: ${label}` : ""}`}>
      <b aria-hidden="true">{two(index)}</b>
      <i aria-hidden="true" />
      <span aria-hidden="true">{two(total)}</span>
      {label && <span aria-hidden="true">{label}</span>}
    </p>
  );
}
