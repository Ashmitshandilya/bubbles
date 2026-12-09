import { describe, expect, it } from "vitest";
import { pickWorld, stepDown, type WorldEnv } from "./worldMode";

const desktop: WorldEnv = { reducedMotion: false, webgl2: true, saveData: false, mobile: false, deviceMemory: 8, hardwareConcurrency: 8, storedTier: null };

describe("pickWorld", () => {
  it("gives a capable desktop the full world", () => {
    expect(pickWorld(desktop)).toEqual({ canWorld: true, start: "world", tier: "full" });
  });
  it("keeps a phone at lite", () => {
    expect(pickWorld({ ...desktop, mobile: true }).tier).toBe("lite");
  });
  it("starts in the list for reduced motion, but still lets the person open the world", () => {
    expect(pickWorld({ ...desktop, reducedMotion: true })).toMatchObject({ canWorld: true, start: "list" });
  });
  it("shows only the list without WebGL2, with Save-Data, little memory or a remembered static tier", () => {
    for (const patch of [{ webgl2: false }, { saveData: true }, { deviceMemory: 2 }, { storedTier: "static" as const }]) {
      expect(pickWorld({ ...desktop, ...patch })).toMatchObject({ canWorld: false, start: "list" });
    }
  });
  it("honours a lite tier remembered from this session", () => {
    expect(pickWorld({ ...desktop, storedTier: "lite" }).tier).toBe("lite");
  });
});

describe("stepDown", () => {
  it("walks full, lite, slower, list and stops", () => {
    expect(stepDown("full")).toBe("lite");
    expect(stepDown("lite")).toBe("slower");
    expect(stepDown("slower")).toBe("list");
    expect(stepDown("list")).toBe("list");
  });
});
