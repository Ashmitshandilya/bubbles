// How much of the home world this visit gets (plan section 4): the same ladder as the landing (full, lite, slower, then the plain list).
// Pure, so the rules are tested. The list is always in the page for screen readers; this only decides what is drawn.
import { canPromote, type Tier } from "../../landing/perf/tier";

export type WorldEnv = {
  reducedMotion: boolean;
  webgl2: boolean;
  saveData: boolean;
  /** a phone or tablet: a coarse pointer or a narrow screen */
  mobile: boolean;
  deviceMemory?: number | null;
  hardwareConcurrency?: number | null;
  /** a tier remembered from earlier this session (the landing writes the same key) */
  storedTier?: Tier | null;
};

export type WorldChoice = {
  /** the 3D world can run on this device at all */
  canWorld: boolean;
  /** what the page shows first: the list for reduced motion and weak devices, the world otherwise */
  start: "world" | "list";
  tier: "lite" | "full";
};

export function pickWorld(env: WorldEnv): WorldChoice {
  const lowMemory = typeof env.deviceMemory === "number" && env.deviceMemory < 4;
  const canWorld = env.webgl2 && !env.saveData && !lowMemory && env.storedTier !== "static";
  const tier = !env.mobile && canPromote(env) && env.storedTier !== "lite" ? "full" : "lite";
  return { canWorld, start: canWorld && !env.reducedMotion ? "world" : "list", tier };
}

export type Level = "full" | "lite" | "slower" | "list";

/** One step down when frames are slow: full to lite, lite to about 30 fps, then the list. */
export const stepDown = (level: Level): Level => (level === "full" ? "lite" : level === "lite" ? "slower" : "list");
