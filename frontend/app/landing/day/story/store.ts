/**
 * Shared, mutable story state. The scroll director writes it once per animation frame; the small interactive
 * islands read it. It lives outside React on purpose: scroll-rate values must never trigger re-renders.
 */

export type Tone = "light" | "dark";

/** `beat` names the matching moment in the night story, so switching looks keeps the visitor's place. */
export const CHAPTERS = [
  { id: "top", key: "enter", label: "Bubbles", len: 140, tone: "light", beat: "hero" },
  { id: "why-today", key: "why", label: "Why today", len: 180, tone: "light", beat: "why" },
  { id: "body", key: "body", label: "Body", len: 220, tone: "dark", beat: "body" },
  { id: "noise", key: "noise", label: "Numbers", len: 140, tone: "light", beat: "story" },
  { id: "how", key: "track", label: "Track", len: 190, tone: "light", beat: "features" },
  { id: "cycle", key: "cycle", label: "Cycle", len: 300, tone: "dark", beat: "features" },
  { id: "connect", key: "connect", label: "Connect", len: 160, tone: "dark", beat: "play" },
  { id: "memory", key: "remember", label: "Memory", len: 230, tone: "dark", beat: "learn" },
  { id: "companion", key: "companion", label: "Companion", len: 230, tone: "dark", beat: "talk" },
  { id: "trust", key: "care", label: "Care", len: 160, tone: "light", beat: "trust" },
  { id: "start", key: "bubbles", label: "Start", len: 140, tone: "light", beat: "start" },
] as const satisfies ReadonlyArray<{ id: string; key: string; label: string; len: number; tone: Tone; beat: string }>;

/** Phones scroll through shorter chapters: 1890vh on desktop becomes about 1510vh. */
export const MOBILE_LEN_FACTOR = 0.8;
/** Scroll length of one chapter in vh, for the given viewport class. */
export const chapterLen = (len: number, mobile: boolean) => (mobile ? len * MOBILE_LEN_FACTOR : len);
/** Total story length in vh. */
export const totalLen = (mobile: boolean) => CHAPTERS.reduce((sum, c) => sum + chapterLen(c.len, mobile), 0);

export type ChapterKey = (typeof CHAPTERS)[number]["key"];
export const CHAPTER_INDEX = Object.fromEntries(CHAPTERS.map((c, i) => [c.key, i])) as Record<ChapterKey, number>;

export type ChapterState = {
  /** 0..1 progress through the chapter's scroll length */
  p: number;
  /** 0..1 fade-in while the previous chapter hands over */
  enter: number;
  /** 0..1 fade-out while handing over to the next chapter */
  exit: number;
};

type Listener = (dt: number) => void;

/** A point on screen (NDC) that Bubbles looks at, and which side of Bubbles it is on. */
export type Focus = { x: number; y: number; side: number };

export const story = {
  active: false,
  reduced: false,
  mobile: false,
  vw: 1280,
  vh: 800,
  /** damped scroll position in px */
  y: 0,
  /** index of the chapter currently on stage */
  current: 0,
  /** 0..1 hand-over from `current` to `current + 1` */
  blend: 0,
  chapters: CHAPTERS.map(() => ({ p: 0, enter: 0, exit: 0 }) as ChapterState),
  /** pointer in normalised device coordinates (-1..1, y up) */
  pointer: { x: 0, y: 0, has: false },
  /** a DOM point Bubbles should look at (NDC), e.g. a hovered signal. Claimed again every frame by whichever chapter owns the gaze. */
  focus: null as null | Focus,
  /** last frame's claim: what Bubbles actually follows (see `rotateFocus`) */
  gaze: null as null | Focus,
  /** Bubbles on screen in CSS px, written by the host each frame */
  bubbles: {
    x: 0, y: 0, horn: { x: 0, y: 0 }, visible: false,
    /** Bubbles' hooves on screen (px) and the pelvis-to-hoof distance */
    feet: { x: 0, y: 0, dy: 0 },
  },
  /** the carry-hop route (Track to Cycle), sampled in screen px by the host */
  hop: { live: false, n: 33, pts: new Float32Array(66), head: 0, dest: { x: 0, y: 0 } },
  /** which body system is lit in the body chapter (-1 none) */
  system: -1,
  /** the visitor pressed "Pause motion": every loop and entrance animation is settled */
  paused: false,
  boops: 0,
  listeners: new Set<Listener>(),
};

/**
 * Put the shared state back to a fresh visit. `story` is a module singleton, so it
 * outlives the page: without this, a visitor who leaves mid-story and comes back
 * (client-side navigation) would find the old gaze, boop count, hop route and chapter
 * progress still in place for the first frames.
 */
export function resetStory() {
  story.current = 0;
  story.blend = 0;
  story.y = 0;
  story.focus = null;
  story.gaze = null;
  story.pointer.has = false;
  story.bubbles.visible = false;
  story.hop.live = false;
  story.hop.head = 0;
  story.system = -1;
  story.boops = 0;
  story.paused = false;
  frameRects.clear();
  for (const c of story.chapters) {
    c.p = 0;
    c.enter = 0;
    c.exit = 0;
  }
}

/**
 * Called once per frame before the chapter islands run. Whatever they claimed last frame
 * becomes the gaze and the claim is cleared, so a chapter that stops claiming (scrolled
 * past, or never released it) cannot leave Bubbles staring at a spot that is gone.
 */
export function rotateFocus() {
  story.gaze = story.focus;
  story.focus = null;
}

/** A timestamp for "this has not happened yet": `now - NEVER` is always huge, whatever `now` is. */
export const NEVER = Number.NEGATIVE_INFINITY;

/**
 * Smoothed horizontal speed in px/s. Pass `from = null` for a sprite that was just
 * placed or teleported (first frame): it has not
 * travelled anywhere, so its speed is 0 rather than the jump divided by one frame.
 */
export function trackSpeed(speed: number, from: number | null, to: number, dt: number) {
  if (from === null) return 0;
  return speed + ((to - from) / Math.max(dt, 1e-3) - speed) * (1 - Math.exp(-8 * dt));
}

/** 0..1 progress of the carry hop from Track into the cycle ring. */
export const hopT = () =>
  story.current === CHAPTER_INDEX.track ? story.blend : story.current > CHAPTER_INDEX.track ? 1 : 0;

/** Make Bubbles say something in its speech bubble. */
export const say = (text: string, ms = 2600) =>
  window.dispatchEvent(new CustomEvent("bubbles:say", { detail: { text, ms } }));

export function onStoryFrame(listener: Listener) {
  story.listeners.add(listener);
  return () => {
    story.listeners.delete(listener);
  };
}

/** True while chapter `index` is the one on stage (it leads the hand-over past its midpoint). */
export const isLead = (index: number) =>
  (story.current === index && story.blend < 0.5) || (story.current === index - 1 && story.blend >= 0.5);

/** Element rects measured first thing each frame, while layout is still clean from the last paint (see `rectOf`). */
const frameRects = new Map<Element, { r: DOMRect; used: boolean }>();

/**
 * An element's viewport rect as of the start of this frame. Reading layout after the frame has written styles forces a
 * synchronous layout for every read (the biggest cost of a throttled scroll); instead the director re-measures every
 * element read last frame before it writes anything (`measureRects`), and chapters read the cached value here. An
 * element seen for the first time is measured on the spot. Gaze and connector lines are one frame behind, which is invisible.
 */
export function rectOf(el: Element): DOMRect {
  const hit = frameRects.get(el);
  if (hit) {
    hit.used = true;
    return hit.r;
  }
  const r = el.getBoundingClientRect();
  frameRects.set(el, { r, used: true });
  return r;
}

/** The director calls this before it writes anything in a frame: re-measure what was read last frame, forget the rest. */
export function measureRects() {
  for (const [el, entry] of frameRects) {
    if (!entry.used || !el.isConnected) frameRects.delete(el);
    else {
      entry.r = el.getBoundingClientRect();
      entry.used = false;
    }
  }
}

/** NDC focus point for Bubbles from a DOM element's centre. */
export function focusOn(el: Element | null): Focus | null {
  if (!el) return null;
  const r = rectOf(el);
  const x = ((r.left + r.width / 2) / story.vw) * 2 - 1;
  const y = -(((r.top + r.height / 2) / story.vh) * 2 - 1);
  return { x, y, side: x >= 0 ? 1 : -1 };
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** progress of `v` through [a, b] */
export const range = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
