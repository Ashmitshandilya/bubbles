// Fasting and festival mode: plain labels and small pure helpers. The server decides every day; this file only words it.

export type FastType = "no_food" | "fruit_only" | "no_water_till_moonrise";
export type FastKind = "day" | "range" | "weekly";

export type FastItem = {
  kind: FastKind;
  type: FastType;
  start?: string;
  end?: string;
  weekday?: number;
};

export type Suggestion = {
  id: string;
  name: string;
  kind: "day" | "range";
  start: string;
  end: string;
  type: FastType;
  expected: boolean;
  sources: string[];
};

export type FastingView = {
  fasts: FastItem[];
  today: { date: string; type: FastType | null };
  upcoming: [string, FastType][];
  suggestions: Suggestion[];
  safety: { show: boolean; line: string | null };
};

export const FAST_TYPES: { value: FastType; label: string }[] = [
  { value: "no_food", label: "No food" },
  { value: "fruit_only", label: "Fruit only" },
  { value: "no_water_till_moonrise", label: "No water until moonrise" },
];

export const FAST_KINDS: { value: FastKind; label: string }[] = [
  { value: "day", label: "One day" },
  { value: "range", label: "A few days" },
  { value: "weekly", label: "Every week" },
];

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function typeLabel(type: FastType | null | undefined): string {
  return FAST_TYPES.find((t) => t.value === type)?.label ?? "";
}

/** Monday is 0, as the server counts weekdays. */
export function weekdayIndex(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return (d + 6) % 7;
}

export function describeFast(item: FastItem): string {
  if (item.kind === "weekly") return `Every ${WEEKDAYS[item.weekday ?? 0]}`;
  if (item.kind === "day" || item.start === item.end) return item.start ?? "";
  return `${item.start} to ${item.end}`;
}

export function suggestionAsItem(s: Suggestion): FastItem {
  return s.kind === "day" ? { kind: "day", type: s.type, start: s.start } : { kind: "range", type: s.type, start: s.start, end: s.end };
}

/** True when the suggestion is already one of the person's fasts, so it is not offered twice. */
export function alreadyAdded(s: Suggestion, fasts: FastItem[]): boolean {
  return fasts.some((f) => f.kind !== "weekly" && f.start === s.start && f.type === s.type);
}
