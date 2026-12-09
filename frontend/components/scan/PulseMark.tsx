// The small cyan pulse that stands where the mascot used to be (plan Phase 3): a dot with a ring that breathes out and fades. It carries no
// face and no mood. Decorative unless given a title. Motion is a CSS animation, off under reduced motion and Pause motion (scan.css).

import type { CSSProperties } from "react";

export function PulseMark({ size = 24, title, className = "", style }: { size?: number; title?: string; className?: string; style?: CSSProperties }) {
  return (
    <span
      data-pulse=""
      className={`sc-pulse ${className}`}
      style={{ width: size, height: size, ...style }}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <i />
      <b />
    </span>
  );
}
