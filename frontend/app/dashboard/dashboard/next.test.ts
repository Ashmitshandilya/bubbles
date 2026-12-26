import { describe, expect, it } from "vitest";
import { comingUpRows, nextRows } from "./next";
import type { CycleInfo, TodayItem } from "./today";

const item = (over: Partial<TodayItem>): TodayItem => ({
  id: "x", slug: null, label: "X", pill: { text: "Low confidence", kind: "low" }, headline: "Something moved.", body: "",
  primary: { label: "Look", href: "/sleep" }, source: {} as TodayItem["source"], ...over,
});
const cycle: CycleInfo = { logged: true, starts: 3, detail: "", next: "2026-12-28", daysUntil: 2 };

describe("Today's next things", () => {
  it("leaves gaps to the lanes", () => {
    const rows = nextRows({ items: [item({ id: "gap-sleep", pill: { text: "Data gap", kind: "gap" } }), item({ id: "change-mood" })], coming: [], orbitWaiting: false });
    expect(rows.map((r) => r.id)).toEqual(["change-mood"]);
  });

  it("says a close period once", () => {
    const coming = comingUpRows(cycle, [{ id: "v1", date: "2027-01-04" }]);
    expect(coming.map((r) => r.id)).toEqual(["period", "v1"]);
    const rows = nextRows({ items: [item({ id: "cycle-next" })], coming, orbitWaiting: false });
    expect(rows.map((r) => r.id)).toEqual(["cycle-next", "v1"]);
  });

  it("orders steps, coming up, wind-down, Orbit and Wrapped", () => {
    const rows = nextRows({
      items: [item({ id: "change-mood" })], coming: comingUpRows(null, [{ id: "v1", date: "2027-01-04" }]),
      windDown: { label: "Wind down", value: "10 minutes", href: "/calm" }, orbitWaiting: true, wrappedYear: 2026,
    });
    expect(rows.map((r) => r.id)).toEqual(["change-mood", "v1", "wind-down", "orbit", "wrapped"]);
  });
});
