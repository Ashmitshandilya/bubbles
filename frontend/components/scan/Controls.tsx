"use client";

// Button, Chip and SoundToggle. A press squishes to 0.94 on a spring (plan 3.8); hover lifts 2 px. Reduced motion and Pause
// motion turn the transform off through the root MotionConfig and leave only the colour change.

import { motion, type HTMLMotionProps } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { HOVER_LIFT, PRESS_SCALE, SPRING_SQUISH } from "../../app/lib/scan-motion";
import { useScan } from "./Root";

const squish = { whileTap: { scale: PRESS_SCALE }, whileHover: { y: HOVER_LIFT }, transition: SPRING_SQUISH } as const;

type ButtonProps = { variant?: "primary" | "secondary" | "quiet"; children: ReactNode } & Omit<HTMLMotionProps<"button">, "children">;

/** Primary cyan (the one bright thing), secondary line, quiet text. */
export function ScanButton({ variant = "primary", className = "", children, ...rest }: ButtonProps) {
  return (
    <motion.button type="button" {...squish} className={`sc-btn sc-btn--${variant}${variant === "primary" ? " sc-soft" : ""} ${className}`} {...rest}>
      {children}
    </motion.button>
  );
}

/** A link that looks like a button, for places that navigate. */
export function ScanLink({ href, variant = "secondary", children }: { href: string; variant?: "primary" | "secondary" | "quiet"; children: ReactNode }) {
  return (
    <Link href={href} className={`sc-btn sc-btn--${variant}${variant === "primary" ? " sc-soft" : ""}`}>
      {children}
    </Link>
  );
}

type ChipProps = { pressed?: boolean; dot?: boolean; children: ReactNode } & Omit<HTMLMotionProps<"button">, "children">;

/** A pill that can be on or off. `dot` adds a round mark so two chips never differ by colour alone. */
export function ScanChip({ pressed, dot = false, children, ...rest }: ChipProps) {
  return (
    <motion.button type="button" aria-pressed={pressed} {...squish} className="sc-chip" {...rest}>
      {dot && <i aria-hidden="true" />}
      {children}
    </motion.button>
  );
}

const Speaker = ({ on }: { on: boolean }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4z" />
    {on ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="m16 9 5 6m0-6-5 6" />}
  </svg>
);

/** Sound is off until it is turned on; the files load only then (plan 3.6). */
export function SoundToggle() {
  const { soundOn, setSoundOn } = useScan();
  return (
    <button type="button" className="sc-icon-btn" aria-pressed={soundOn} aria-label="Sound" title={soundOn ? "Sound on" : "Sound off"} onClick={() => setSoundOn(!soundOn)}>
      <Speaker on={soundOn} />
    </button>
  );
}
