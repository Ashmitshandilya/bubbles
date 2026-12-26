"use client";

import type { CSSProperties, PointerEvent } from "react";

/**
 * Soap bubbles in pure CSS. They float in a chapter's back layer, away from the copy, and pop under a finger or a
 * click (Bubbles notices), then grow back. Decorative: aria-hidden and not reachable by keyboard.
 */
type Bubble = { x: number; y: number; s: number; d: number; rot: number };

const FIELDS: Record<"hero" | "why" | "care" | "finale", Bubble[]> = {
  // Right half and the strip above the headline; the copy sits bottom left.
  hero: [
    { x: 84, y: 22, s: 150, d: 9, rot: 20 },
    { x: 66, y: 12, s: 64, d: 7, rot: 140 },
    { x: 94, y: 56, s: 84, d: 11, rot: 260 },
    { x: 72, y: 60, s: 46, d: 8, rot: 80 },
    { x: 48, y: 18, s: 38, d: 10, rot: 200 },
    { x: 14, y: 22, s: 54, d: 12, rot: 310 },
  ],
  why: [
    { x: 6, y: 22, s: 72, d: 10, rot: 90 },
    { x: 95, y: 18, s: 56, d: 8, rot: 200 },
    { x: 44, y: 88, s: 48, d: 9, rot: 30 },
    { x: 95, y: 80, s: 90, d: 12, rot: 280 },
  ],
  care: [
    { x: 80, y: 16, s: 96, d: 11, rot: 40 },
    { x: 93, y: 74, s: 60, d: 9, rot: 160 },
    { x: 8, y: 84, s: 74, d: 10, rot: 250 },
  ],
  // Along both edges; the finale copy is centred.
  finale: [
    { x: 9, y: 30, s: 120, d: 9, rot: 60 },
    { x: 92, y: 24, s: 96, d: 11, rot: 180 },
    { x: 18, y: 72, s: 54, d: 8, rot: 300 },
    { x: 86, y: 70, s: 140, d: 10, rot: 20 },
    { x: 4, y: 52, s: 38, d: 12, rot: 120 },
  ],
};

/** How long a popped bubble stays gone before it grows back. */
const BACK_MS = 2600;

type Vars = CSSProperties & Record<`--${string}`, string | number>;

function pop(event: PointerEvent<HTMLSpanElement>) {
  const el = event.currentTarget;
  if (el.dataset.pop !== undefined) return;
  el.dataset.pop = "";
  window.dispatchEvent(new CustomEvent("bubbles:pop"));
  window.setTimeout(() => delete el.dataset.pop, BACK_MS);
}

export function SoapCss({ variant }: { variant: keyof typeof FIELDS }) {
  return (
    <div className="cw-soapcss" aria-hidden="true">
      {FIELDS[variant].map((b, k) => (
        <span key={k} onPointerDown={pop} style={{ "--x": `${b.x}%`, "--y": `${b.y}%`, "--s": b.s, "--d": `${b.d}s`, "--rot": `${b.rot}deg` } as Vars}>
          {/* the droplets a pop throws out */}
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      ))}
    </div>
  );
}
