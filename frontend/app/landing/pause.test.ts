import { describe, expect, it } from "vitest";
import { applyPaused, PAUSE_STORAGE_KEY, readPaused, restorePaused } from "./pause";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};
const root = () => {
  const attrs = new Set<string>();
  return { toggleAttribute: (n: string, on?: boolean) => (on ? attrs.add(n) : attrs.delete(n), on ?? false), attrs };
};

describe("pause motion", () => {
  it("sets the page attribute and remembers the choice only when asked", () => {
    const r = root();
    const s = store();
    expect(applyPaused(r, true, false, s)).toBe(true);
    expect(r.attrs.has("data-paused")).toBe(true);
    expect(s.m.size).toBe(0);
    applyPaused(r, true, true, s);
    expect(s.m.get(PAUSE_STORAGE_KEY)).toBe("1");
    applyPaused(r, false, true, s);
    expect(r.attrs.has("data-paused")).toBe(false);
    expect(s.m.size).toBe(0);
  });
  it("restores the remembered choice, and survives storage that throws", () => {
    const s = store();
    s.setItem(PAUSE_STORAGE_KEY, "1");
    const r = root();
    expect(restorePaused(r, s)).toBe(true);
    expect(readPaused({ getItem: () => { throw new Error("blocked"); } })).toBe(false);
  });
});
