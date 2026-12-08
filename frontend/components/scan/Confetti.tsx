"use client";

// Six to ten small cyan and pink bubbles that rise and pop once (plan 3.8). Only Milestone.tsx may import this: a design-lint rule
// rejects it anywhere else, so it can never fire for a single log, in Talk or after a hard check-in.

import { motion } from "motion/react";
import { useMemo } from "react";

const COLORS = ["var(--scan-accent)", "var(--scan-pink)", "var(--scan-accent)", "var(--scan-blue)"] as const;

/** Deterministic spread (no Math.random during render), so the same milestone looks the same and tests are stable. */
export function specks(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count;
    return { id: i, x: (t - 0.5) * 220 + (i % 2 ? 12 : -12), rise: 70 + ((i * 37) % 60), size: 6 + ((i * 5) % 7), color: COLORS[i % COLORS.length], delay: (i % 4) * 0.06 };
  });
}

export function Confetti({ count = 8, onDone }: { count?: number; onDone?: () => void }) {
  const items = useMemo(() => specks(Math.min(10, Math.max(6, count))), [count]);
  return (
    <span aria-hidden="true" style={{ position: "absolute", left: "50%", bottom: 0, width: 0, height: 0, pointerEvents: "none" }}>
      {items.map((s, i) => (
        <motion.span
          key={s.id}
          style={{ position: "absolute", left: 0, bottom: 0, width: s.size, height: s.size, marginLeft: -s.size / 2, borderRadius: "50%", background: s.color, boxShadow: "inset 1px 1px 0 rgba(255,255,255,0.5)" }}
          initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
          animate={{ x: s.x, y: -s.rise, opacity: [0, 1, 1, 0], scale: [0.4, 1, 1, 1.5] }}
          transition={{ duration: 1.2, delay: s.delay, ease: "easeOut", times: [0, 0.15, 0.7, 1] }}
          onAnimationComplete={i === items.length - 1 ? onDone : undefined}
        />
      ))}
    </span>
  );
}
