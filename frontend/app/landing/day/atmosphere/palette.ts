/**
 * Colour script for the day landing: "A day in Bubbles' sky". Pure data and pure helpers, no DOM.
 * Each chapter has one painted sky; the page cross-fades between them by opacity, so nothing is repainted while scrolling.
 * Gradients are mixed in OKLab, never in sRGB, which is what made chapter hand-overs muddy.
 *
 * Contrast is enforced by the tests here: every sky, sampled through the copy zone, must hold WCAG 4.5 for body text
 * and 3 for large text against the chapter's text colour (after its scrim, where it has one).
 */
import type { Tone } from "../story/store";

export type Hex = `#${string}`;

export type SkyStops = { top: Hex; mid: Hex; horizon: Hex };
/** A soft radial wash behind copy: composited over the sky before text contrast is measured. */
export type Scrim = { color: Hex; alpha: number };

export type ChapterPalette = {
  key: string;
  tone: Tone;
  sky: SkyStops;
  text: Hex;
  scrim: Scrim | null;
};

export const INK: Hex = "#2B1A3F";
export const BLUSH: Hex = "#FFF6FA";

/** Where the middle stop sits in the sky gradient (0 = top, 1 = horizon). */
export const SKY_MID_STOP = 0.5;
/** The band of the viewport where copy lives, as a fraction of the height. */
export const COPY_ZONE = { from: 0.12, to: 0.78 } as const;

/** In chapter order (same order and keys as CHAPTERS in story/store.ts). */
export const COLOR_SCRIPT = [
  { key: "enter", tone: "light", sky: { top: "#E6D3FF", mid: "#FFC9E3", horizon: "#FFD9B5" }, text: INK, scrim: null },
  { key: "why", tone: "light", sky: { top: "#EBDCFF", mid: "#FFE0EF", horizon: "#FFF0E4" }, text: INK, scrim: null },
  { key: "body", tone: "dark", sky: { top: "#13294B", mid: "#2A3E86", horizon: "#6E5BC9" }, text: BLUSH, scrim: null },
  { key: "noise", tone: "light", sky: { top: "#D6E8FF", mid: "#EEF5FF", horizon: "#FFFFFF" }, text: INK, scrim: null },
  { key: "track", tone: "light", sky: { top: "#FFD9A8", mid: "#FFB7A0", horizon: "#FF9DB8" }, text: INK, scrim: null },
  { key: "cycle", tone: "dark", sky: { top: "#2B1038", mid: "#5A2058", horizon: "#B8467A" }, text: BLUSH, scrim: { color: "#1C0A26", alpha: 0.4 } },
  { key: "connect", tone: "dark", sky: { top: "#12123A", mid: "#2B2A78", horizon: "#9A5BB5" }, text: BLUSH, scrim: null },
  { key: "remember", tone: "dark", sky: { top: "#0A0A22", mid: "#1D1A4D", horizon: "#5B3A78" }, text: BLUSH, scrim: null },
  { key: "companion", tone: "dark", sky: { top: "#170C2B", mid: "#3A1A4A", horizon: "#A04574" }, text: BLUSH, scrim: null },
  { key: "care", tone: "light", sky: { top: "#F1E6F8", mid: "#FAEFF4", horizon: "#FFF4EA" }, text: INK, scrim: null },
  { key: "bubbles", tone: "light", sky: { top: "#F4C9E2", mid: "#FFD0C0", horizon: "#FFE6B5" }, text: INK, scrim: null },
] as const satisfies ReadonlyArray<ChapterPalette>;

/** The cycle chapter's sky takes 45 percent of the phase colour into mid and horizon. */
const PHASE_TINT = 0.45;
export const PHASE_COLORS = {
  period: "#E8336F",
  follicular: "#FF8A7A",
  ovulation: "#FFC37A",
  luteal: "#B49BFF",
} as const satisfies Record<string, Hex>;
export const PHASE_ORDER = ["period", "follicular", "ovulation", "luteal"] as const;

/**
 * How far phase colours are lifted toward white when they are TEXT (phase names, the big day number) on the
 * cycle sky, which is tinted by those same colours: red on red-plum was 1.7:1. Rings and dots keep the true colours.
 */
const PHASE_INK_LIFT = 0.5;

export type TimeOfDay = "dawn" | "day" | "dusk" | "night";
export type TimeVariant = Pick<ChapterPalette, "tone" | "sky" | "text" | "scrim">;

/** Four variants of the opening chapter, picked from the visitor's own clock after load ("her sky follows your clock"). */
export const ENTER_VARIANTS: Record<TimeOfDay, TimeVariant> = {
  dawn: COLOR_SCRIPT[0],
  day: { tone: "light", sky: { top: "#CFE3FF", mid: "#F2E3FF", horizon: "#FFEBD0" }, text: INK, scrim: null },
  dusk: { tone: "light", sky: { top: "#F0C4E8", mid: "#FFB8A8", horizon: "#FFC98F" }, text: INK, scrim: null },
  // The night horizon is bright enough to wash out the hero copy that sits down to it; the plum scrim
  // (as in the cycle chapter) restores blush text to 5:1 and the pink accent to 3.3:1 (large text).
  night: { tone: "dark", sky: { top: "#1A1442", mid: "#43296E", horizon: "#9B5C8F" }, text: BLUSH, scrim: { color: "#1C0A26", alpha: 0.4 } },
};

/** A phase colour as text ink on the cycle sky (see PHASE_INK_LIFT). */
export const phaseInk = (hex: string): Hex => mixOklab(hex, "#FFFFFF", PHASE_INK_LIFT);

/** Local hour (0..23) to a time-of-day variant. */
export function timeOfDay(hour: number): TimeOfDay {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 9) return "dawn";
  if (h >= 9 && h < 17) return "day";
  if (h >= 17 && h < 21) return "dusk";
  return "night";
}

/* ---------------------------------------------------------------------- OKLab and contrast */

type Rgb = readonly [number, number, number];
type Lab = readonly [number, number, number];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** "#RGB" or "#RRGGBB" to 0..255 channels. Throws on anything else: palette data must be valid. */
export function hexToRgb(hex: string): Rgb {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Invalid hex colour: ${hex}`);
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb: Rgb): Hex {
  const to = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${to(rgb[0])}${to(rgb[1])}${to(rgb[2])}`.toUpperCase() as Hex;
}

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const fromLinear = (v: number) => {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return clamp01(c) * 255;
};

/** sRGB (0..255) to OKLab (Bjorn Ottosson's matrices). */
function toOklab(rgb: Rgb): Lab {
  const r = toLinear(rgb[0]);
  const gr = toLinear(rgb[1]);
  const b = toLinear(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * gr + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * gr + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * gr + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab to sRGB (0..255), clamped to gamut. */
function fromOklab(lab: Lab): Rgb {
  const l = Math.pow(lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2], 3);
  const m = Math.pow(lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2], 3);
  const s = Math.pow(lab[0] - 0.0894841775 * lab[1] - 1.291485548 * lab[2], 3);
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** Mix two colours in OKLab. `t` is clamped to 0..1; the result is an uppercase hex. */
export function mixOklab(a: string, b: string, t: number): Hex {
  const k = clamp01(t);
  const la = toOklab(hexToRgb(a));
  const lb = toOklab(hexToRgb(b));
  return rgbToHex(fromOklab([lerp(la[0], lb[0], k), lerp(la[1], lb[1], k), lerp(la[2], lb[2], k)]));
}

/** Plain sRGB alpha blend of `over` onto `base`, like CSS compositing. Used for scrims. */
export function composite(base: string, over: string, alpha: number): Hex {
  const a = clamp01(alpha);
  const x = hexToRgb(base);
  const y = hexToRgb(over);
  return rgbToHex([lerp(x[0], y[0], a), lerp(x[1], y[1], a), lerp(x[2], y[2], a)]);
}

/** WCAG relative luminance, 0..1. */
function luminance(hex: string): number {
  const [r, gr, b] = hexToRgb(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(gr) + 0.0722 * toLinear(b);
}

/** WCAG contrast ratio, 1..21, symmetric in its arguments. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/* ---------------------------------------------------------------------- sky sampling and blending */

/** Sky colour at height `h` (0 = top, 1 = horizon), mid stop at SKY_MID_STOP, mixed in OKLab. */
export function sampleSky(sky: SkyStops, h: number): Hex {
  const y = clamp01(h);
  return y <= SKY_MID_STOP
    ? mixOklab(sky.top, sky.mid, y / SKY_MID_STOP)
    : mixOklab(sky.mid, sky.horizon, (y - SKY_MID_STOP) / (1 - SKY_MID_STOP));
}

/** Sky colour at `h` with the chapter scrim composited over it: what the text actually sits on. */
export function backdropAt(p: Pick<ChapterPalette, "sky" | "scrim">, h: number): Hex {
  const base = sampleSky(p.sky, h);
  return p.scrim ? composite(base, p.scrim.color, p.scrim.alpha) : base;
}

/** The same gradient as CSS, interpolated in OKLab. */
export const skyCss = (s: SkyStops) =>
  `linear-gradient(in oklab, ${s.top} 0%, ${s.mid} ${SKY_MID_STOP * 100}%, ${s.horizon} 100%)`;

/**
 * Where on the four-phase scale an example day is: 0 period, 1 follicular, 2 ovulation, 3 luteal,
 * fractions in between mix neighbours in OKLab. Out-of-range values clamp.
 */
export function phaseColorAt(phaseMix: number): Hex {
  const x = Math.min(PHASE_ORDER.length - 1, Math.max(0, Number.isFinite(phaseMix) ? phaseMix : 0));
  const i = Math.min(PHASE_ORDER.length - 2, Math.floor(x));
  return mixOklab(PHASE_COLORS[PHASE_ORDER[i]], PHASE_COLORS[PHASE_ORDER[i + 1]], x - i);
}

export const CYCLE_INDEX = COLOR_SCRIPT.findIndex((c) => c.key === "cycle");

/** The cycle chapter's palette tinted for a point in the example day (mid and horizon only). */
export function cycleAt(phaseMix: number): ChapterPalette {
  const base: ChapterPalette = COLOR_SCRIPT[CYCLE_INDEX];
  const tint = phaseColorAt(phaseMix);
  return {
    ...base,
    sky: {
      top: base.sky.top,
      mid: mixOklab(base.sky.mid, tint, PHASE_TINT),
      horizon: mixOklab(base.sky.horizon, tint, PHASE_TINT),
    },
  };
}
