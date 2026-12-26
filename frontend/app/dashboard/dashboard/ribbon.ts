// The last 7 days as Today draws them: for each day, which kinds were logged. Pure. A day with nothing is "not logged", never a zero.

import { dayKey } from "./today";
import type { TrackerEntry } from "./types";

export const RIBBON_KINDS = ["sleep", "mood", "hydration", "activity", "nutrition"] as const;
export type RibbonKind = (typeof RIBBON_KINDS)[number];

const WORD: Record<RibbonKind, string> = { sleep: "sleep", mood: "mood", hydration: "water", activity: "movement", nutrition: "meals" };

export interface RibbonDay {
  key: string;
  /** One or two letters under the dot. */
  short: string;
  /** What a screen reader says for the day. */
  label: string;
  /** 0 = nothing logged, 1 = one kind, 2 = two or three, 3 = four or five. */
  level: 0 | 1 | 2 | 3;
  today: boolean;
}

const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

export function ribbonDays(entries: Partial<Record<RibbonKind, TrackerEntry[]>>, now: Date): RibbonDay[] {
  const logged = new Map<string, Set<RibbonKind>>();
  for (const kind of RIBBON_KINDS) {
    for (const entry of entries[kind] ?? []) {
      const key = dayKey(entry.date);
      logged.set(key, (logged.get(key) ?? new Set()).add(kind));
    }
  }
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
    const key = dayKey(date);
    const kinds = RIBBON_KINDS.filter((k) => logged.get(key)?.has(k));
    const n = kinds.length;
    return {
      key,
      short: date.toLocaleDateString(undefined, { weekday: "narrow" }),
      label: `${date.toLocaleDateString(undefined, { weekday: "long" })}: ${n ? `${list(kinds.map((k) => WORD[k]))} logged` : "not logged"}`,
      level: n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : 3,
      today: i === 6,
    };
  });
}
