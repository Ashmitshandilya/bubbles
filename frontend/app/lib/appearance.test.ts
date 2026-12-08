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
      const env = {
        localStorage: { getItem: () => { if (broken) throw new Error("blocked"); return stored; } },
        window: { matchMedia: () => { if (broken) throw new Error("no"); return { matches: deviceLight }; } },
        document: { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; } } },
      };
      new Function("localStorage", "window", "document", APPEARANCE_SCRIPT)(env.localStorage, env.window, env.document);
      return attrs["data-appearance"];
    }
    it("uses a saved choice first", () => {
      expect(run("dark", true)).toBe("dark");
      expect(run("light", false)).toBe("light");
    });
    it("follows the device otherwise, dark when it cannot tell", () => {
      expect(run(null, true)).toBe("light");
      expect(run(null, false)).toBe("dark");
      expect(run("auto", true)).toBe("light");
      expect(run(null, false, true)).toBe("dark");
    });
  });
});
