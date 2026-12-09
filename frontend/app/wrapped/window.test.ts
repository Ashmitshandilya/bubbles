import { describe, expect, it } from "vitest";
import fixture from "./window.fixture.json";
import { markWrappedSeen, wrappedSeen, wrappedWindow } from "./window";

describe("the Wrapped window", () => {
  it("is open on exactly the days the server says (shared fixture)", () => {
    for (const c of fixture.cases) {
      const [y, m, d] = c.today.split("-").map(Number);
      expect(wrappedWindow(new Date(y, m - 1, d, 12)), c.today).toEqual({ open: c.open, year: c.year });
    }
  });
  it("opens for any month in the preview, for the year in progress or just ended", () => {
    expect(wrappedWindow(new Date(2026, 11, 8), true)).toEqual({ open: true, year: 2026 });
    expect(wrappedWindow(new Date(2027, 2, 1), true)).toEqual({ open: true, year: 2026 });
  });
  it("remembers that this browser opened it, and never throws without storage", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(wrappedSeen(storage, 2026)).toBe(false);
    markWrappedSeen(storage, 2026);
    expect(wrappedSeen(storage, 2026)).toBe(true);
    expect(wrappedSeen(storage, 2027)).toBe(false);
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(wrappedSeen(broken, 2026)).toBe(false);
    expect(() => markWrappedSeen(broken, 2026)).not.toThrow();
    expect(wrappedSeen(null, 2026)).toBe(false);
  });
});
