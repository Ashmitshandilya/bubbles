import { describe, expect, it } from "vitest";
import { MAX_SHORTCUTS, loggedLine, readShortcuts } from "./shortcuts";

const one = (over: Record<string, unknown> = {}) => ({ id: "0a1b2c3d4e5f", kind: "repeat", label: "Repeat yesterday's drinks", detail: "3 drinks, 750 ml in all. Nothing is saved until you tap.", ...over });

describe("reading the shortcuts", () => {
  it("keeps whole shortcuts and drops the rest", () => {
    expect(readShortcuts([one(), one({ id: "bad id" }), one({ kind: "other" }), one({ label: "" }), 4, null])).toEqual([{ id: "0a1b2c3d4e5f", kind: "repeat", label: "Repeat yesterday's drinks", detail: "3 drinks, 750 ml in all. Nothing is saved until you tap." }]);
    expect(readShortcuts(undefined)).toEqual([]);
    expect(readShortcuts({ not: "a list" })).toEqual([]);
  });

  it("shows at most four, and never carries entries from the server's answer", () => {
    const many = Array.from({ length: 7 }, (_, i) => one({ id: `aabbcc00112${i}`, entries: [{ volume: 9999 }] }));
    const got = readShortcuts(many);
    expect(got).toHaveLength(MAX_SHORTCUTS);
    expect(JSON.stringify(got)).not.toContain("9999");
  });
});

describe("the line after a tap", () => {
  it("says how many entries were saved", () => {
    expect(loggedLine({ logged: 3 })).toBe("Logged 3 entries.");
    expect(loggedLine({ logged: 1 })).toBe("Logged 1 entry.");
    expect(loggedLine({})).toBe("Logged.");
    expect(loggedLine(null)).toBe("Logged.");
    expect(loggedLine({ logged: -2 })).toBe("Logged.");
  });
});
