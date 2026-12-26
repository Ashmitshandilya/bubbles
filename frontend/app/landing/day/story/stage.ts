/**
 * Choreography. Each chapter is a function of its scroll progress `p` that says where Bubbles stands, what she does
 * and what she looks at. The host blends neighbouring chapters during hand-overs, so every move is continuous.
 */
import { feelAt, feelBand } from "./feel";
import { lerp, range, smooth } from "./store";

export type PoseName = "idle" | "wave" | "pointA" | "pointB" | "present" | "think" | "sit" | "cheer" | "surprised" | "fly" | "lookBack";

export type Stand = {
  /** screen position of her hips, -1..1 from the centre, y up */
  x: number;
  y: number;
  /** her height as a fraction of the viewport height */
  tall: number;
  pose: PoseName;
  turn: number;
  look: "pointer" | "focus" | "left" | "right" | "up";
  show: number;
  /** 0..1: how tightly she tracks the spot (1 = glued, for walking a path or riding a page element) */
  stiff?: number;
  /** stand on a page element instead of a screen spot: the seat beside the why card, the body hub, the cycle orbit or the finale */
  at?: "seat" | "systems" | "orbit" | "finale";
};

/** Memory walk (desktop): four waymark stones and the three legs Bubbles walks between them. */
export const WALK_STOPS = [0, 1 / 3, 2 / 3, 1] as const;
const WALK_LEGS = [[0.16, 0.27], [0.41, 0.52], [0.66, 0.77]] as const;
const walkU = (p: number) => WALK_LEGS.reduce((sum, [a, b]) => sum + smooth(range(p, a, b)) / 3, 0);
/** Pelvis position on the walk (-1..1), with three soft hills between the stones. */
export const walkPoint = (u: number) => ({ x: lerp(-0.62, 0.3, u), y: -0.62 + 0.03 * Math.abs(Math.sin(3 * Math.PI * u)) });

/** The carry hop (Track to Cycle): the arc's lift in viewport fractions. */
export const HOP_LIFT = { desktop: [0, -0.3], mobile: [-0.34, -0.06] } as const;

type Chapter = (p: number, mobile: boolean) => Stand;

const enter: Chapter = (p, m) => {
  const dive = smooth(range(p, 0.4, 1));
  return m
    ? { x: 0.02, y: 0.3, tall: 0.26, pose: dive > 0.25 ? "pointB" : "idle", turn: dive * -0.5, look: "pointer", show: 1 }
    : { x: lerp(0.3, 0.22, dive), y: -0.36, tall: 0.45, pose: dive > 0.2 ? "pointB" : "idle", turn: dive * -0.55, look: dive > 0.2 ? "left" : "pointer", show: 1 };
};

const why: Chapter = (p, m) => ({ x: -0.3, y: -0.6, tall: m ? 0.13 : 0.3, pose: p < 0.2 ? "wave" : "pointA", turn: 0.5, look: "right", show: 1, at: "seat", stiff: 1 });

const body: Chapter = (_p, m) => ({ x: 0.4, y: -0.3, tall: m ? 0.2 : 0.34, pose: "idle", turn: 0, look: "focus", show: 1, at: "systems", stiff: 0.6 });

const noise: Chapter = (p, m) => ({ x: 0, y: m ? -0.72 : -0.62, tall: m ? 0.2 : 0.26, pose: p < 0.55 ? "surprised" : "think", turn: 0, look: p < 0.55 ? "pointer" : "up", show: 1 });

const track: Chapter = (p, m) => {
  const pose: PoseName = p < 0.45 ? "idle" : p < 0.78 ? "present" : "cheer";
  return m
    ? { x: 0.6, y: -0.88, tall: 0.14, pose, turn: 0.45, look: "focus", show: 1 }
    : { x: -0.64, y: -0.5, tall: 0.36, pose, turn: 0.5, look: "focus", show: 1 };
};

const cycle: Chapter = (p, m) => {
  const day = range(p, 0.04, 0.62) * 27.999;
  if (p < 0.68) return { x: 0.45, y: 0.2, tall: m ? 0.15 : 0.22, pose: "sit", turn: 0, look: feelBand(feelAt(day)) === "heavy" ? "focus" : "pointer", show: 1, at: "orbit", stiff: 1 };
  return m
    ? { x: 0.5, y: 0.28, tall: 0.15, pose: "pointB", turn: -0.35, look: "left", show: 1 }
    : { x: 0.02, y: -0.42, tall: 0.27, pose: "pointA", turn: 0.45, look: "right", show: 1 };
};

const connect: Chapter = (_p, m) => ({ x: 0, y: m ? -0.12 : -0.2, tall: m ? 0.16 : 0.23, pose: "idle", turn: 0, look: "focus", show: 1 });

const remember: Chapter = (p, m) => {
  const travel = smooth(range(p, 0.05, 0.9));
  // Desktop: Bubbles walks the memory road in three legs, pausing on a stone while each zoom level reads.
  const wp = walkPoint(walkU(p));
  const walking = WALK_LEGS.some(([a, b]) => p > a && p < b);
  return {
    x: m ? lerp(0.45, 0.6, travel) : wp.x,
    y: m ? 0.6 : wp.y,
    tall: m ? 0.13 : 0.23,
    pose: p > 0.86 ? "lookBack" : "idle",
    turn: p > 0.86 ? -0.7 : 0.7,
    look: p > 0.86 ? "left" : m || walking ? "right" : "up",
    show: 1,
    stiff: m ? 0 : 1,
  };
};

const companion: Chapter = (p, m) => {
  const pose: PoseName = p < 0.16 ? "idle" : p < 0.6 ? "think" : "present";
  return m
    ? { x: 0.66, y: 0.6, tall: 0.13, pose, turn: -0.35, look: "focus", show: 1 }
    : { x: 0.4, y: -0.4, tall: 0.43, pose, turn: -0.3, look: p < 0.6 ? "focus" : "pointer", show: 1 };
};

const care: Chapter = (p, m) => ({
  x: lerp(0.66, -0.66, range(p, 0.02, 0.95)) * (m ? 0.75 : 1),
  y: m ? -0.8 : -0.6,
  tall: m ? 0.16 : 0.24,
  pose: "present",
  turn: -0.55,
  look: "up",
  show: 1,
});

const bubbles: Chapter = (p, m) => ({ x: 0, y: m ? -0.32 : -0.46, tall: m ? 0.31 : 0.39, pose: p < 0.45 ? "wave" : "idle", turn: 0, look: "pointer", show: 1, at: "finale", stiff: 0.6 });

export const STAGE: ReadonlyArray<Chapter> = [enter, why, body, noise, track, cycle, connect, remember, companion, care, bubbles];
