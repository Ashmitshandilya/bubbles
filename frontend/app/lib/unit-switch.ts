// Pure helpers for showing and entering a body measurement in lbs or kg. The API always stores lbs for these trackers.
// No React. Tested in unit-switch.test.ts.

import { LB_PER_KG } from "./fitness-calc";

export type SwitchUnit = "lbs" | "kg";

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Stored value (lbs) -> the unit on screen. */
export function toShownUnit(lbs: number, unit: SwitchUnit): number {
  return unit === "kg" ? round1(lbs / LB_PER_KG) : lbs;
}

/** Value typed on screen -> lbs for the API. */
export function toStoredUnit(value: number, unit: SwitchUnit): number {
  return unit === "kg" ? round1(value * LB_PER_KG) : value;
}

/**
 * An edit body (built from the values shown on screen) -> the body the API stores. Only the fields that carry the unit switch are
 * converted, and only when kg is showing; everything else, including the date, passes through unchanged.
 */
export function editBodyToStored(
  body: Record<string, string | number>,
  switchedIds: readonly string[],
  unit: SwitchUnit,
): Record<string, string | number> {
  if (unit !== "kg") return body;
  const next = { ...body };
  for (const id of switchedIds) {
    const value = next[id];
    if (typeof value === "number") next[id] = toStoredUnit(value, "kg");
  }
  return next;
}

const KEY_PREFIX = "bubbles.unit.";

/** Per-viewer convenience only: the last unit chosen on this device. Falls back to lbs when storage is unavailable. */
export function readUnitPreference(scope: string): SwitchUnit {
  try {
    return window.localStorage.getItem(KEY_PREFIX + scope) === "kg" ? "kg" : "lbs";
  } catch {
    return "lbs";
  }
}

export function saveUnitPreference(scope: string, unit: SwitchUnit): void {
  try {
    window.localStorage.setItem(KEY_PREFIX + scope, unit);
  } catch {
    // Private window or blocked storage: the choice lasts for this visit only.
  }
}
