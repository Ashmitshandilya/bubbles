"use client";

// Bubbles by night: the same unicorn as the day story, drawn in stars. The lines join up as the last chapter scrolls into view. Only
// line lengths and opacity change; with motion off the whole figure is simply there.
import { motion, useTransform, type MotionValue } from "motion/react";
import { seg, smooth } from "../scroll";

/** Each stroke is a run of stars, in the order it is drawn. Coordinates share the head's drawing space (cranium near 0, 0). */
const STROKES: readonly (readonly (readonly [number, number])[])[] = [
  [[34, 196], [22, 100], [50, 62], [104, 62], [136, 44], [140, 14], [120, -4], [88, -32], [72, -60], [42, -90], [8, -100]],
  [[8, -100], [-28, -94], [-52, -148], [-44, -82], [-96, -52], [-124, 0], [-102, 52], [-128, 112], [-96, 164], [-118, 200]],
  [[-28, -94], [-70, -40], [-66, 18], [-88, 74], [-62, 128], [-72, 190]],
  [[20, -96], [68, -204], [50, -80]],
  [[26, -16], [40, -25], [56, -18]],
];

/** The turns of the horn. */
const HORN_TURNS = "M33 -126L54 -116M44 -150L59 -144M55 -175L63 -172";

const path = (points: readonly (readonly [number, number])[]) => `M${points.map(([x, y]) => `${x} ${y}`).join("L")}`;

function Stroke({ points, at, draw }: { points: (typeof STROKES)[number]; at: number; draw: MotionValue<number> }) {
  // each stroke has its own stretch of the scroll, overlapping the next
  const step = 0.7 / STROKES.length;
  const own = useTransform(draw, (v) => smooth(seg(v, at * step, (at + 1) * step + 0.3)));
  const lit = useTransform(own, (v) => Math.min(1, v * 1.6));
  return (
    <>
      <motion.path className="ld-star-line" d={path(points)} style={{ pathLength: own, opacity: lit }} />
      <motion.g style={{ opacity: lit }}>
        {points.map(([x, y]) => (
          <g key={`${x} ${y}`}>
            <circle className="ld-star-halo" cx={x} cy={y} r="11" />
            <circle className="ld-star" cx={x} cy={y} r="3.4" />
          </g>
        ))}
      </motion.g>
    </>
  );
}

export function StarBubbles({ draw }: { draw: MotionValue<number> }) {
  const last = useTransform(draw, (v) => smooth(seg(v, 0.72, 1)));
  return (
    <svg className="ld-stars" viewBox="-150 -225 310 440" role="img" aria-label="Bubbles, the unicorn, drawn in stars">
      {STROKES.map((points, k) => (
        <Stroke key={k} points={points} at={k} draw={draw} />
      ))}
      {/* the finishing touches: the horn's turns, a bright tip and the heart clip */}
      <motion.g style={{ opacity: last }}>
        <path className="ld-star-line" d={HORN_TURNS} />
        <circle className="ld-star-halo ld-star-halo--pink" cx="68" cy="-204" r="20" />
        <circle className="ld-star ld-star--pink" cx="68" cy="-204" r="5.5" />
        <path className="ld-star--pink" d="M-84-48c-3-6-13-5-13 3 0 6 8 11 13 14 5-3 13-8 13-14 0-8-10-9-13-3Z" />
      </motion.g>
    </svg>
  );
}
