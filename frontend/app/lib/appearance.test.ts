import { describe, expect, it } from "vitest";
import { APPEARANCE_KEY, APPEARANCE_SCRIPT, readAppearance, resolveAppearance, writeAppearance } from "./appearance";

describe("appearance", () => {
  it("defaults to match my device and ignores junk", () => {
    expect(readAppearance(null)).toBe("auto");
    expect(readAppearance({ getItem: () => "purple" })).toBe("auto");
    expect(readAppearance({ getItem: () => { throw new Error("blocked"); } })).toBe("auto");
  });

  it("round-trips a choice", () => {
    const data: Record<string, string> = {};
    const store = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
    expect(writeAppearance(store, "light")).toBe(true);
    expect(data[APPEARANCE_KEY]).toBe("light");
    expect(readAppearance(store)).toBe("light");
  });

  it("does not throw when storage is blocked", () => {
    expect(writeAppearance({ setItem: () => { throw new Error("full"); } }, "dark")).toBe(false);
    expect(writeAppearance(null, "dark")).toBe(false);
  });

  it("resolves a choice, and auto follows the device", () => {
    expect(resolveAppearance("dark", true)).toBe("dark");
    expect(resolveAppearance("light", false)).toBe("light");
    expect(resolveAppearance("auto", true)).toBe("light");
    expect(resolveAppearance("auto", false)).toBe("dark");
  });

  describe("the pre-paint script", () => {
    function run(stored: string | null, deviceLight: boolean, broken = false) {
      const attrs: Record<string, string> = {};
      const metas: Record<string, string>[] = [];
      const listeners: Record<string, () => void> = {};
      let saved = stored;
      const device = { matches: deviceLight, addEventListener: (_: string, f: () => void) => { listeners.device = f; } };
      const env = {
        localStorage: { getItem: () => { if (broken) throw new Error("blocked"); return saved; } },
        window: {
          matchMedia: () => { if (broken) throw new Error("no"); return device; },
          addEventListener: (name: string, f: () => void) => { listeners[name] = f; },
        },
        document: {
          documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; } },
          querySelector: () => (metas[0] ? { setAttribute: (k: string, v: string) => { metas[0][k] = v; } } : null),
          createElement: () => { const m: Record<string, string> = {}; return { m, setAttribute: (k: string, v: string) => { m[k] = v; } }; },
          head: { appendChild: (el: { m: Record<string, string> }) => { metas.push(el.m); } },
        },
      };
      new Function("localStorage", "window", "document", APPEARANCE_SCRIPT)(env.localStorage, env.window, env.document);
      return { look: () => attrs["data-appearance"], metas, device, listeners, save: (v: string) => { saved = v; } };
    }
    it("puts back Pause motion before the first paint, and only when it was chosen", () => {
      for (const [kept, paused] of [["1", true], [null, false]] as const) {
        const attrs: Record<string, string> = {};
        const store = { getItem: (key: string) => (key === "bubbles-pause-motion" ? kept : "light") };
        const win = { matchMedia: () => ({ matches: true, addEventListener: () => {} }), addEventListener: () => {} };
        const doc = { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; } }, querySelector: () => ({ setAttribute: () => {} }) };
        new Function("localStorage", "window", "document", APPEARANCE_SCRIPT)(store, win, doc);
        expect("data-paused" in attrs).toBe(paused);
      }
    });
    it("uses a saved choice first", () => {
      expect(run("dark", true).look()).toBe("dark");
      expect(run("light", false).look()).toBe("light");
    });
    it("follows the device otherwise, dark when it cannot tell", () => {
      expect(run(null, true).look()).toBe("light");
      expect(run(null, false).look()).toBe("dark");
      expect(run("auto", true).look()).toBe("light");
      expect(run(null, false, true).look()).toBe("dark");
    });
    it("colours the browser bar from the choice, never from the device", () => {
      const day = run("light", false);
      expect(day.metas).toEqual([{ name: "theme-color", content: "#FFF5F9" }]);
      expect(run("dark", true).metas).toEqual([{ name: "theme-color", content: "#050A12" }]);
    });
    it("draws again for another tab, an old page brought back, and a device change, keeping one tag", () => {
      const page = run("light", false);
      page.save("dark");
      page.listeners.storage();
      expect(page.look()).toBe("dark");
      page.save("auto");
      page.device.matches = true;
      page.listeners.device();
      expect(page.look()).toBe("light");
      page.save("dark");
      page.listeners.pageshow();
      expect(page.look()).toBe("dark");
      expect(page.metas).toHaveLength(1);
    });
  });
});
