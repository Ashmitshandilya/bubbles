// Pure reading of the one-tap shortcuts in GET /today ("repeat yesterday's drinks", "your usual tea") and the answer of POST /me/shortcuts/{id}.
// No React: unit-tested in shortcuts.test.ts. The server never sends the entries: it rebuilds them from the person's own logs when a shortcut is tapped.

export interface Shortcut {
  id: string;
  kind: "repeat" | "routine";
  label: string;
  detail: string;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const text = (value: unknown): string => (typeof value === "string" ? value : "");

export const MAX_SHORTCUTS = 4;

export function readShortcuts(raw: unknown): Shortcut[] {
  const out: Shortcut[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const s = record(item);
    if (!s || !/^[a-f0-9]{6,40}$/.test(text(s.id)) || !text(s.label) || (s.kind !== "repeat" && s.kind !== "routine")) continue;
    out.push({ id: text(s.id), kind: s.kind, label: text(s.label), detail: text(s.detail) });
  }
  return out.slice(0, MAX_SHORTCUTS);
}

/** The line after a tap: how many entries were saved, in plain words. */
export function loggedLine(raw: unknown): string {
  const n = record(raw)?.logged;
  const count = typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  return count === 0 ? "Logged." : count === 1 ? "Logged 1 entry." : `Logged ${count} entries.`;
}
