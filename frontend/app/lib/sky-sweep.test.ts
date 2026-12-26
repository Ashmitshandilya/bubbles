import { describe, expect, it, vi } from "vitest";
import { sweepSky } from "./sky-sweep";

function fakeDoc(now: string, transitions = true) {
  const attrs = new Map([["data-appearance", now]]);
  const added: string[] = [];
  let finish = () => {};
  const doc = {
    documentElement: {
      getAttribute: (k: string) => attrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => void attrs.set(k, v),
      removeAttribute: (k: string) => void attrs.delete(k),
    },
    body: { append: (el: { className: string }) => void added.push(el.className) },
    createElement: () => ({ className: "", setAttribute: () => {}, remove: () => void added.pop() }),
    startViewTransition: transitions
      ? (update: () => Promise<void>) => {
          const ran = update();
          return { finished: new Promise<void>((done) => (finish = done)).then(() => ran) };
        }
      : undefined,
  };
  return { doc: doc as unknown as Document, attrs, added, finish: () => finish() };
}

describe("the day and night sweep", () => {
  it("changes the look at once where there are no view transitions, motion is calm, or nothing changes", () => {
    for (const [now, transitions, still] of [["dark", false, false], ["dark", true, true], ["light", true, false]] as const) {
      const { doc, attrs, added } = fakeDoc(now, transitions);
      const draw = vi.fn();
      sweepSky("light", draw, doc, still);
      expect(draw).toHaveBeenCalledOnce();
      expect(attrs.has("data-sweep")).toBe(false);
      expect(added).toEqual([]);
    }
  });

  it("raises a sun for day and clears it when the sweep is over", async () => {
    const { doc, attrs, added, finish } = fakeDoc("dark");
    const draw = vi.fn();
    sweepSky("light", draw, doc, false);
    expect(draw).toHaveBeenCalledOnce();
    expect(attrs.get("data-sweep")).toBe("light");
    expect(added).toEqual(["sky-orb sky-orb--light"]);
    finish();
    await new Promise((done) => setTimeout(done, 90));
    expect(attrs.has("data-sweep")).toBe(false);
    expect(added).toEqual([]);
  });
});
