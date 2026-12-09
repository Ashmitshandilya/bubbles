// Plain colour maths for the contrast tests: WCAG luminance and contrast, and an sRGB alpha blend (like CSS compositing).
// Pure, no DOM. The Night Scan token test and the landing's contrast test both read their colours through this.

export type Hex = `#${string}`;
type Rgb = readonly [number, number, number];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** "#RGB" or "#RRGGBB" to 0..255 channels. Throws on anything else: palette data must be valid. */
function hexToRgb(hex: string): Rgb {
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
