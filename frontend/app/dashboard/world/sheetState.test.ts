import { describe, expect, it } from "vitest";
import { hrefFor, readOpen } from "./sheetState";

const q = (s: string) => new URLSearchParams(s);
const PANELS = ["worth", "coming"];

describe("readOpen", () => {
  it("reads a place, a chain and a panel", () => {
    expect(readOpen(q("area=sleep"), PANELS)).toEqual({ kind: "area", id: "sleep" });
    expect(readOpen(q("link=sleep-mood"), PANELS)).toEqual({ kind: "link", a: "sleep", b: "mood" });
    expect(readOpen(q("panel=worth"), PANELS)).toEqual({ kind: "panel", id: "worth" });
  });
  it("ignores anything it does not know", () => {
    expect(readOpen(q("area=nope"), PANELS)).toBeNull();
    expect(readOpen(q("link=sleep-sleep"), PANELS)).toBeNull();
    expect(readOpen(q("link=sleep"), PANELS)).toBeNull();
    expect(readOpen(q("panel=hacked"), PANELS)).toBeNull();
    expect(readOpen(q(""), PANELS)).toBeNull();
  });
  it("round-trips through hrefFor", () => {
    for (const open of [{ kind: "area", id: "water" }, { kind: "link", a: "sleep", b: "move" }, { kind: "panel", id: "coming" }] as const) {
      expect(readOpen(new URL(hrefFor(open), "http://x").searchParams, PANELS)).toEqual(open);
    }
    expect(hrefFor(null)).toBe("/dashboard");
  });
});
