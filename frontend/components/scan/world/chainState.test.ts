import { describe, expect, it } from "vitest";
import { chainFor, chainRow, chainsForWorld, isEarned, type LinkEvidence } from "./chainState";

const L = (a: string, b: string, extra: Partial<LinkEvidence> = {}): LinkEvidence => ({ a, b, association: true, ...extra });

describe("chainState", () => {
  it("draws nothing when there is no link", () => {
    expect(chainFor({ a: "sleep", b: "mood", association: false }, 12)).toBeNull();
  });
  it("draws a thread for an association that has not been tested", () => {
    expect(chainFor(L("sleep", "mood"), 12)).toMatchObject({ form: "thread", forged: 0 });
  });
  it("forges one steel link per guess that held while it is being tested", () => {
    expect(chainFor(L("sleep", "mood", { ledger: { held: 3, guesses: 4 } }), 12)).toMatchObject({ form: "forming", forged: 3, total: 12 });
  });
  it("earns a full chain at 65% of 6 or more, and not before", () => {
    expect(isEarned({ held: 4, guesses: 6 })).toBe(true);
    expect(isEarned({ held: 3, guesses: 6 })).toBe(false);
    expect(isEarned({ held: 5, guesses: 5 })).toBe(false);
    expect(chainFor(L("a", "b", { ledger: { held: 8, guesses: 11 } }), 12)).toMatchObject({ form: "full", forged: 12 });
  });
  it("fades back to ghosts when an earned link stops holding up, and never snaps", () => {
    const c = chainFor(L("a", "b", { wasEarned: true, ledger: { held: 3, guesses: 9 } }), 12);
    expect(c).toMatchObject({ form: "fading" });
    expect(c!.forged).toBeGreaterThan(0);
    expect(c!.forged).toBeLessThan(12);
  });
  it("never attaches a chain to a gap", () => {
    expect(chainFor(L("sleep", "water", { ledger: { held: 9, guesses: 10 } }), 12, new Set(["water"]))).toBeNull();
  });
  it("shows at most three chains, the ones that held best", () => {
    const ev = [
      L("a", "b", { ledger: { held: 8, guesses: 11 } }),
      L("c", "d"),
      L("e", "f", { ledger: { held: 2, guesses: 3 } }),
      L("g", "h", { ledger: { held: 9, guesses: 10 } }),
      L("i", "j", { ledger: { held: 1, guesses: 4 } }),
    ];
    const out = chainsForWorld(ev, 12);
    expect(out).toHaveLength(3);
    expect(out.map((c) => c.a)).toEqual(["g", "a", "e"]);
  });
  it("words a chain without calling it a cause", () => {
    const name = (id: string) => ({ sleep: "Sleep", mood: "Mood" })[id] ?? id;
    const row = chainRow(name, chainFor(L("sleep", "mood", { ledger: { held: 8, guesses: 11 } }), 12)!);
    expect(row).toBe("Sleep and Mood: holding up, 8 of 11");
    expect(row).not.toMatch(/cause/i);
  });
});
