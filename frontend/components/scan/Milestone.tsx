"use client";

// The only door to the confetti. A milestone is one of a few real things (the last screen of a person's Wrapped is one: it happens once a year); there is no way to ask for it for a single log.
// Nothing shows with reduced motion or Pause motion, and nothing shows in Talk or after a hard check-in (those screens never render this).

import { useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { Confetti } from "./Confetti";
import { useScan } from "./Root";

export const MILESTONES = ["first-week-logged", "quit-milestone", "experiment-finished", "wrapped-finale"] as const;
export type MilestoneKind = (typeof MILESTONES)[number];

/** Wraps the line that announces the milestone; the bubbles rise once from under it. `celebrate` flips true when it really happens. */
export function Milestone({ kind, celebrate, children }: { kind: MilestoneKind; celebrate: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const { paused } = useScan();
  const [done, setDone] = useState(false);
  const show = celebrate && !done && !reduced && !paused;
  return (
    <div data-milestone={kind} style={{ position: "relative" }}>
      {children}
      {show && <Confetti onDone={() => setDone(true)} />}
    </div>
  );
}
