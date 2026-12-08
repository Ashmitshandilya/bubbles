"use client";

// Panel (an unboxed section opened by a gradient hairline: no box, so never a box in a box), Readout (a number with its unit, a word and a real gap state) and Sheet
// (bottom on a phone, side on a computer, drag to close).

import { AnimatePresence, animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { createPortal } from "react-dom";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { DURATION, EASE_SCAN, EASE_SETTLE, SPRING_UI, SWEEP_FROM, SWEEP_TO } from "../../app/lib/scan-motion";
import { useScan } from "./Root";

/** A thin bright band that passes once whenever `playKey` changes (and on first show when `onMount`). Transform only. */
function Sweep({ playKey, onMount }: { playKey: string | number | undefined; onMount: boolean }) {
  const reduced = useReducedMotion();
  const first = useRef(true);
  const skip = reduced || playKey === undefined || (first.current && !onMount);
  useEffect(() => {
    first.current = false;
  }, [playKey]);
  if (skip) return null;
  return (
    <span className="sc-sweep" aria-hidden="true">
      <motion.span key={playKey} initial={{ x: SWEEP_FROM }} animate={{ x: SWEEP_TO }} transition={{ duration: DURATION.sweep, ease: EASE_SETTLE }} style={{ left: 0 }} />
    </span>
  );
}

/** `sweep`: change it to run one scan sweep over the panel (new data arrived). */
export function Panel({ children, sweep, sweepOnMount = false, as: Tag = "section", label }: { children: ReactNode; sweep?: string | number; sweepOnMount?: boolean; as?: "section" | "div" | "article"; label?: string }) {
  return (
    <Tag className="sc-panel" aria-label={label}>
      <Sweep playKey={sweep} onMount={sweepOnMount} />
      {children}
    </Tag>
  );
}

const format = (v: number, digits: number) => v.toFixed(digits);

/** A number with its unit and a plain word beside it. A missing value is a dashed ring and "No data yet", never zero or calm. */
export function Readout({ label, value, unit, digits = 0, note, gapText = "No data yet" }: { label: string; value: number | null; unit?: string; digits?: number; note?: string; gapText?: string }) {
  const { paused } = useScan();
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(value ?? 0);
  const text = useTransform(motionValue, (v) => format(v, digits));
  const counted = useRef(false);

  useLayoutEffect(() => {
    if (value === null) return;
    // Counts up once, the first time a value shows. Later values change in place: numbers never animate on every re-render.
    if (counted.current || reduced || paused) {
      motionValue.set(value);
      counted.current = true;
      return;
    }
    counted.current = true;
    motionValue.set(0);
    const run = animate(motionValue, value, { duration: DURATION.countUp, ease: EASE_SCAN });
    return () => run.stop();
  }, [value, reduced, paused, motionValue]);

  const gap = value === null;
  return (
    <div className="sc-readout" data-gap={gap ? "" : undefined}>
      <p className="sc-label">{label}</p>
      <p className="sc-readout-value sc-disp" data-private>
        {gap ? (
          <>
            <span className="sc-gap-ring" aria-hidden="true" />
            <span className="sc-readout-gap">{gapText}</span>
          </>
        ) : (
          <>
            <motion.span className="sc-mono" aria-label={`${format(value, digits)}${unit ? ` ${unit}` : ""}`}>{text}</motion.span>
            {unit && <span className="sc-readout-unit">{unit}</span>}
          </>
        )}
      </p>
      {note && <p className="sc-readout-note">{note}</p>}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const read = () => setWide(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  return wide;
}

/** A modal sheet: focus moves in, Tab stays inside, Escape and the scrim close it, a drag (or a throw) closes it, and focus returns. */
export function ScanSheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const wide = useWide();
  const { scope } = useScan();
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const controls = useDragControls();

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const frame = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("button")?.focus());
    return () => {
      cancelAnimationFrame(frame);
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [open]);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const items = [...(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const axis = wide ? "x" : "y";
  const hidden = wide ? { x: "100%" } : { y: "100%" };
  // Portalled to <body> so no other stacking context can paint over it, with the same theme scope as the screen that opened it.
  if (!host) return null;
  return createPortal(
    <div data-theme={scope} className="sc-portal">
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="scrim" className="sc-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.sheet }} aria-hidden="true" />
          <motion.div
            key="sheet"
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={`sc-sheet ${wide ? "sc-sheet--side" : "sc-sheet--bottom"}`}
            initial={hidden}
            animate={{ x: 0, y: 0 }}
            exit={hidden}
            transition={SPRING_UI}
            drag={axis}
            dragControls={controls}
            dragListener={false}
            dragConstraints={{ top: 0, left: 0, right: 0, bottom: 0 }}
            dragElastic={{ top: 0, left: 0, right: 0.4, bottom: 0.4 }}
            onDragEnd={(_, info) => {
              const far = wide ? info.offset.x : info.offset.y;
              const fast = wide ? info.velocity.x : info.velocity.y;
              if (far > 120 || fast > 600) onClose();
            }}
            onKeyDown={onKeyDown}
          >
            <div onPointerDown={(e) => controls.start(e)} style={{ touchAction: "none", cursor: "grab" }}>
              {!wide && <div className="sc-grab" aria-hidden="true" />}
              <div className="sc-sheet-head">
                <h2 id={titleId} className="sc-disp" style={{ fontSize: "1.4rem" }}>{title}</h2>
                <button type="button" className="sc-icon-btn" aria-label="Close" onPointerDown={(e) => e.stopPropagation()} onClick={onClose}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
              </div>
            </div>
            <div className="sc-sheet-body">{children}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
    </div>,
    host,
  );
}
