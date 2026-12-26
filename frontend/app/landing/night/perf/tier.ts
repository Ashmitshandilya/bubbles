/**
 * How much of the landing a visit gets. Pure functions and one small ring buffer: nothing here touches the DOM, so it is unit-tested
 * in node.
 *
 *   static  the calm document: poster, same copy (reduced motion, no WebGL2, Save-Data, a lost context)
 *   low     the 3D body at 0.75 pixels per point (1 on a phone), its slow turn drawn at half rate (a computer still slow in lite)
 *   lite    the 3D body at 1 pixel per point (1.25 on a phone): phones, and any computer that turns out to be slow in full
 *   full    the 3D body at up to 1.5 pixels per point (a desktop-class computer)
 *
 * The body is see-through and drawn from both sides, so its cost is the pixels it fills: each step down fills about half as many.
 * A slow visit steps down, never to static, so the effect stays and only gets lighter.
 */

export type Tier = "static" | "low" | "lite" | "full";

export type TierEnv = {
  reducedMotion: boolean;
  webgl2: boolean;
  saveData: boolean;
  mobile: boolean;
  /** navigator.deviceMemory in GB, when the browser reports it */
  deviceMemory?: number | null;
  /** navigator.hardwareConcurrency, when the browser reports it */
  hardwareConcurrency?: number | null;
  /** a demotion remembered from earlier in this session (sessionStorage) */
  storedTier?: Tier | null;
};

export const TIER_STORAGE_KEY = "bubbles-tier";

const isTier = (v: unknown): v is Tier => v === "static" || v === "low" || v === "lite" || v === "full";

/** Desktop-class hardware may start in full. Phones never do; few cores or little memory stay lite. */
export function canPromote(env: Pick<TierEnv, "mobile" | "deviceMemory" | "hardwareConcurrency">) {
  if (env.mobile) return false;
  if (typeof env.deviceMemory === "number" && env.deviceMemory < 4) return false;
  if (typeof env.hardwareConcurrency === "number" && env.hardwareConcurrency <= 4) return false;
  return true;
}

/** Whether a visit moves at all. Everything that can render 3D starts in lite; a remembered "static" stays static. */
export function pickInitialTier(env: TierEnv): Tier {
  if (env.reducedMotion || !env.webgl2 || env.saveData) return "static";
  return env.storedTier === "static" ? "static" : "lite";
}

export function readStoredTier(storage: Pick<Storage, "getItem"> | null | undefined): Tier | null {
  try {
    const v = storage?.getItem(TIER_STORAGE_KEY);
    return isTier(v) ? v : null;
  } catch {
    return null;
  }
}

export function writeStoredTier(storage: Pick<Storage, "setItem"> | null | undefined, tier: Tier) {
  try {
    storage?.setItem(TIER_STORAGE_KEY, tier);
  } catch {
    // private mode or blocked storage: the demotion just is not remembered
  }
}

/** Pixel-ratio ceiling for the 3D body. A phone's small canvas keeps a little more, so the glow stays crisp on a dense screen. */
export function worldDprCap(tier: Tier, narrow = false): number {
  if (tier === "full") return 1.5;
  if (tier === "low") return narrow ? 1 : 0.75;
  return narrow ? 1.25 : 1;
}

/** One step lighter after a run of slow frames. Low is the floor: the body keeps moving, more lightly. */
export const nextTier = (tier: Exclude<Tier, "static">): Exclude<Tier, "static"> => (tier === "full" ? "lite" : "low");

/** Where a visit starts: a demotion remembered from earlier in this visit, else full on desktop-class hardware, else lite. */
export function startTier(env: Pick<TierEnv, "mobile" | "deviceMemory" | "hardwareConcurrency" | "storedTier">): Exclude<Tier, "static"> {
  if (env.storedTier === "low" || env.storedTier === "lite") return env.storedTier;
  return !env.mobile && canPromote(env) ? "full" : "lite";
}

const DEMOTE_FRAMES = 90;
const DEMOTE_P95_MS = 24;

/** Fixed-size ring buffer of frame times in ms. */
export class FrameMonitor {
  private readonly buf = new Float32Array(DEMOTE_FRAMES);
  private head = 0;
  private count = 0;

  push(ms: number) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.buf[this.head] = ms;
    this.head = (this.head + 1) % this.buf.length;
    if (this.count < this.buf.length) this.count += 1;
  }

  reset() {
    this.head = 0;
    this.count = 0;
  }

  /** Slow for a full 90 frames: the 95th percentile (nearest rank) is above 24 ms. */
  shouldDemote(): boolean {
    if (this.count < DEMOTE_FRAMES) return false;
    const sorted = Float32Array.from(this.buf).sort();
    return sorted[Math.ceil(0.95 * DEMOTE_FRAMES) - 1] > DEMOTE_P95_MS;
  }
}
