// What stands behind Today's "one next thing", after the daily look's own cards: the brief's next steps, what is coming up, the wind-down,
// Orbit's question and Wrapped. Pure. Gaps are left out: today's lanes already show them and log them.

import { formatDay, type CycleInfo, type TodayItem } from "./today";
import type { TrackerEntry } from "./types";

export interface NextRow { id: string; label: string; value: string; href: string }

/** The period window (when known and not long past) and booked visits, soonest first as given. */
export function comingUpRows(cycle: CycleInfo | null, visits: TrackerEntry[] | null): NextRow[] {
  const period = cycle?.next && cycle.daysUntil !== undefined && cycle.daysUntil >= -7 ? cycle.next : null;
  return [
    ...(period ? [{ id: "period", label: "Period expected", value: `around ${formatDay(period)}`, href: "/cycle" }] : []),
    ...(visits ?? []).map((v) => ({
      id: v.id,
      label: `${v.specialty ? `${v.specialty} visit` : "Doctor visit"}${v.doctor_name ? ` with ${v.doctor_name}` : ""}`,
      value: formatDay(v.date),
      href: "/care",
    })),
  ];
}

export function nextRows({ items, coming, windDown, orbitWaiting, wrappedYear }: {
  items: TodayItem[];
  coming: NextRow[];
  windDown?: { label: string; value: string; href: string } | null;
  orbitWaiting: boolean;
  wrappedYear?: number | null;
}): NextRow[] {
  const steps = items.flatMap((item): NextRow[] =>
    item.pill.kind === "gap" || item.primary === "add-water" ? [] : [{ id: item.id, label: item.headline, value: item.primary.label, href: item.primary.href }],
  );
  const said = new Set(steps.map((s) => s.id));
  return [
    ...steps,
    // The period is already said by its own step when it is close.
    ...coming.filter((row) => !(row.id === "period" && said.has("cycle-next"))),
    ...(windDown ? [{ id: "wind-down", ...windDown }] : []),
    ...(orbitWaiting ? [{ id: "orbit", label: "Today's Orbit question is waiting", value: "Answer it", href: "/orbit" }] : []),
    ...(wrappedYear ? [{ id: "wrapped", label: `Your Bubbles Wrapped ${wrappedYear} is open`, value: "Take a look", href: "/wrapped" }] : []),
  ];
}
