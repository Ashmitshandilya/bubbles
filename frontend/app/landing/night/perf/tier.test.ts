import { describe, expect, it } from "vitest";
import { FrameMonitor, TIER_STORAGE_KEY, canPromote, pickInitialTier, readStoredTier, worldDprCap, writeStoredTier, type TierEnv } from "./tier";

const desktop: TierEnv = { reducedMotion: false, webgl2: true, saveData: false, mobile: false, deviceMemory: 8, hardwareConcurrency: 12, storedTier: null };

describe("who gets motion, and at what quality", () => {
  it("stays still for reduced motion, no WebGL2, Save-Data or a remembered drop to static", () => {
    for (const env of [{ reducedMotion: true }, { webgl2: false }, { saveData: true }, { storedTier: "static" as const }]) {
      expect(pickInitialTier({ ...desktop, ...env })).toBe("static");
    }
    expect(pickInitialTier(desktop)).toBe("lite");
  });

  it("never starts a phone or a small computer in full", () => {
    expect(canPromote(desktop)).toBe(true);
    expect(canPromote({ ...desktop, mobile: true })).toBe(false);
    expect(canPromote({ ...desktop, deviceMemory: 2 })).toBe(false);
    expect(canPromote({ ...desktop, hardwareConcurrency: 4 })).toBe(false);
  });

  it("never draws more than 1.5 pixels per point", () => {
    expect(worldDprCap("full")).toBe(1.5);
    expect(worldDprCap("lite")).toBe(1.25);
  });

  it("remembers a demotion, and shrugs off blocked storage", () => {
    const store = new Map<string, string>();
    writeStoredTier({ setItem: (k, v) => void store.set(k, v) }, "lite");
    expect(store.get(TIER_STORAGE_KEY)).toBe("lite");
    expect(readStoredTier({ getItem: (k) => store.get(k) ?? null })).toBe("lite");
    expect(
      readStoredTier({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBeNull();
  });
});

describe("FrameMonitor", () => {
  const run = (ms: number, frames: number) => {
    const m = new FrameMonitor();
    for (let i = 0; i < frames; i += 1) m.push(ms);
    return m.shouldDemote();
  };
  it("steps down only after 90 slow frames", () => {
    expect(run(40, 89)).toBe(false);
    expect(run(40, 90)).toBe(true);
    expect(run(16.7, 200)).toBe(false);
  });
});
