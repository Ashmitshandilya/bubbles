"use client";

// Chapter 2: two crossed tapes of words that run on their own (a CSS animation, so the compositor carries it) and lean with the speed of the
// scroll. Nothing here reads layout while you scroll. The words are also plain text for a screen reader and for the still page.
import { motion, useScroll, useSpring, useTransform, useVelocity } from "motion/react";
import { MARQUEE_BOTTOM, MARQUEE_TOP } from "../data";
import { AfterDark } from "./AfterDark";
import { useMotionMode } from "./hooks";

function Cross() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 4l12 12M16 4L4 16" fill="none" stroke="currentColor" strokeWidth="3.5" />
    </svg>
  );
}

/** The words twice over, so sliding by half a row brings it back to where it started. */
function Row({ words, className }: { words: string[]; className: string }) {
  return (
    <div className={`ld-mrow ld-disp ${className}`} aria-hidden="true">
      {Array.from({ length: 4 }, (_, rep) => words.map((w) => (
        <span key={`${rep}-${w}`}>
          {w}
          <Cross />
        </span>
      )))}
    </div>
  );
}

export function Marquee() {
  const moving = useMotionMode();
  const { scrollY } = useScroll();
  const speed = useSpring(useVelocity(scrollY), { stiffness: 300, damping: 50 });
  const skewX = useTransform(speed, [-3000, 0, 3000], [10, 0, -10], { clamp: true });
  return (
    <section id="marq" data-pose="1.55,0,6.6,.35,1" data-pose-m="0,.4,9.6,.25,1" className="ld-marq" aria-label="No streaks, no guilt trips, no ads. It never diagnoses.">
      <motion.div style={moving ? { skewX } : undefined}>
        <div className="ld-tape">
          <Row words={MARQUEE_TOP} className="ld-outline" />
        </div>
        <div className="ld-tape ld-tape--under">
          <Row words={MARQUEE_BOTTOM} className="ld-faint" />
        </div>
      </motion.div>
      {/* she leans over the loud tape */}
      <div className="ld-lean" aria-hidden="true">
        <AfterDark uid="dusk-tape" />
      </div>
    </section>
  );
}
