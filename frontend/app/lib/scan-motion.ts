// Night Scan motion tokens (plan 3.4). The CSS twins live in app/tokens.css (--ease-scan, --ease-settle, --scan-dur-*);
// scan-motion.test.ts holds the two together. Only transform, opacity, clip-path and filter are ever animated.

/** Arrivals. */
export const EASE_SCAN = [0.22, 1, 0.36, 1] as const;
/** Camera moves. */
export const EASE_SETTLE = [0.65, 0, 0.35, 1] as const;

/** Seconds: taps 160 ms, sheets 280 ms, camera flights 600 to 900 ms (700 ms default). */
export const DURATION = { tap: 0.16, sheet: 0.28, flight: 0.7, sweep: 0.9, countUp: 0.8 } as const;

/** Press and release: a small, quick spring with one small overshoot (plan 3.8). Never for health numbers. */
export const SPRING_SQUISH = { type: "spring", stiffness: 400, damping: 22 } as const;
/** Anything that can be interrupted: a sheet you throw, a toggle. bounce 0.2 is inside the 0.15 to 0.25 band. */
export const SPRING_UI = { type: "spring", bounce: 0.2, duration: 0.4 } as const;

/** How far a pressed bubble, chip or button shrinks, and how far hover lifts it (px). */
export const PRESS_SCALE = 0.94;
export const HOVER_LIFT = -2;

/** A sweep band is 28% as wide as its panel, so "-100%" to "360%" of its own width carries it from just outside the left edge to just past the right. */
export const SWEEP_FROM = "-100%";
export const SWEEP_TO = "360%";

/** Whether the page's Pause motion control is on (`<html data-paused>`, set by app/landing/story/motion.ts). */
export function isPausedRoot(root: Pick<Element, "hasAttribute"> | null | undefined): boolean {
  return Boolean(root?.hasAttribute("data-paused"));
}
