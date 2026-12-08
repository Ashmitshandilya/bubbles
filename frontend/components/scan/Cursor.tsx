"use client";

// The cursor (plan 3.5) and the cursor glow (3.9): a small ring that trails a fine pointer, grows over buttons with a few px of pull,
// becomes a reticle over anything marked data-cursor="reticle", shows a short label from data-cursor-label, and carries a soft cyan halo.
// Fine pointers only, never on touch, off with reduced motion and Pause motion. The native cursor is never hidden, and the ring steps
// out of the way over text fields. Position is written straight to two elements (transform only) from one rAF loop that sleeps when still.

import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useScan } from "./Root";

const PULL = 6; // px a button pulls the ring toward its centre at most
const INTERACTIVE = 'button, a[href], [role="button"], summary, [data-cursor]';
const TEXT = 'input, textarea, select, [contenteditable="true"]';

type Kind = "default" | "button" | "reticle" | "hidden";

export function ScanCursor() {
  const reduced = useReducedMotion();
  const { paused } = useScan();
  const [fine, setFine] = useState(false);
  const [kind, setKind] = useState<Kind>("hidden");
  const [label, setLabel] = useState("");
  const ring = useRef<HTMLDivElement>(null);
  const halo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    const read = () => setFine(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);

  const on = fine && !reduced && !paused;
  useEffect(() => {
    if (!on) return;
    const target = { x: 0, y: 0 };
    const ringAt = { x: 0, y: 0 };
    const haloAt = { x: 0, y: 0 };
    let frame = 0;
    let seen = false;

    const step = () => {
      ringAt.x += (target.x - ringAt.x) * 0.28;
      ringAt.y += (target.y - ringAt.y) * 0.28;
      haloAt.x += (target.x - haloAt.x) * 0.14;
      haloAt.y += (target.y - haloAt.y) * 0.14;
      if (ring.current) ring.current.style.transform = `translate3d(${ringAt.x}px, ${ringAt.y}px, 0)`;
      if (halo.current) halo.current.style.transform = `translate3d(${haloAt.x}px, ${haloAt.y}px, 0)`;
      const still = Math.abs(target.x - haloAt.x) < 0.3 && Math.abs(target.y - haloAt.y) < 0.3;
      frame = still ? 0 : requestAnimationFrame(step);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = e.target instanceof Element ? e.target : null;
      let next: Kind = "default";
      let text = "";
      let x = e.clientX;
      let y = e.clientY;
      if (el?.closest(TEXT)) next = "hidden";
      else {
        const hit = el?.closest<HTMLElement>(INTERACTIVE);
        if (hit) {
          next = hit.dataset.cursor === "reticle" ? "reticle" : "button";
          text = hit.dataset.cursorLabel ?? "";
          if (next === "button") {
            const r = hit.getBoundingClientRect();
            x += Math.max(-PULL, Math.min(PULL, (r.left + r.width / 2 - x) * 0.2));
            y += Math.max(-PULL, Math.min(PULL, (r.top + r.height / 2 - y) * 0.2));
          }
        }
      }
      setKind((k) => (k === next ? k : next));
      setLabel((l) => (l === text ? l : text));
      target.x = x;
      target.y = y;
      if (!seen) {
        seen = true;
        ringAt.x = haloAt.x = x;
        ringAt.y = haloAt.y = y;
      }
      if (!frame) frame = requestAnimationFrame(step);
    };
    const leave = () => setKind("hidden");

    document.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      document.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
      setKind("hidden");
    };
  }, [on]);

  if (!on) return null;
  const hidden = kind === "hidden" ? "" : undefined;
  return (
    <>
      <div ref={halo} className="sc-halo" aria-hidden="true" data-hidden={hidden} data-near={kind === "button" || kind === "reticle" ? "" : undefined} />
      <div ref={ring} className="sc-cursor" aria-hidden="true" data-kind={kind} data-hidden={hidden}>
        {label && <span>{label}</span>}
      </div>
    </>
  );
}
