// The share card: an image made on this phone with a canvas, from an allow-list of facts about how often the person showed up (never what they logged).
// Nothing is uploaded: the image goes to the phone's share sheet or is saved. share.test.ts holds the fields, and every string the canvas paints, to the allow-list.

import { SHARE_FIELDS, type ShareField, type Wrapped } from "./story";

export const CARD = { width: 1080, height: 1920 } as const;
const BRAND = "Bubbles Wrapped";
const SITE = "heybubbles.in";

const LABEL: Record<ShareField, string> = {
  days_with_bubbles: "days with Bubbles",
  logging_days: "days logged",
  active_month: "most active month",
  longest_run: "longest stretch in a row",
};

export interface ShareLine {
  field: ShareField;
  value: string;
  label: string;
}

/** The facts that may go on the card, in a fixed order, taken only from the allow-listed fields. Anything else in the answer is ignored. */
export function shareLines(w: Pick<Wrapped, "share">): ShareLine[] {
  const out: ShareLine[] = [];
  for (const field of SHARE_FIELDS) {
    const v = (w.share as Record<string, unknown>)[field];
    if (typeof v === "number" && Number.isFinite(v)) out.push({ field, value: String(v), label: LABEL[field] });
    else if (typeof v === "string" && v.trim()) out.push({ field, value: v.trim(), label: LABEL[field] });
  }
  return out;
}

/** Everything the card says, so a test can hold it to the allow-list. */
export function cardTexts(title: string, lines: ShareLine[]): string[] {
  return [BRAND, title, ...lines.flatMap((l) => [l.value, l.label]), SITE];
}

/** Colours read from the Night Scan tokens at draw time (no colour is written here), and the font families. */
export interface Palette {
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  blue: string;
  pink: string;
  ice: string;
  font: string;
  body: string;
}

/** The part of a canvas context the card uses, so a test can stand in for it. */
export interface Ctx {
  fillStyle: unknown;
  strokeStyle: unknown;
  font: string;
  textAlign: unknown;
  textBaseline: unknown;
  shadowColor: string;
  shadowBlur: number;
  lineWidth: number;
  globalAlpha: number;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  beginPath(): void;
  arc(x: number, y: number, r: number, a: number, b: number): void;
  fill(): void;
  stroke(): void;
  save(): void;
  restore(): void;
  measureText(text: string): { width: number };
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): { addColorStop(offset: number, color: string): void };
}

function fit(ctx: Ctx, text: string, max: number, size: number, family: string): void {
  let s = size;
  ctx.font = `700 ${s}px ${family}`;
  while (s > 40 && ctx.measureText(text).width > max) {
    s -= 8;
    ctx.font = `700 ${s}px ${family}`;
  }
}

/** Draws the card. Pure given a context: the same lines and palette always paint the same strings. */
export function drawShareCard(ctx: Ctx, title: string, lines: ShareLine[], p: Palette): void {
  const { width: W, height: H } = CARD;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);
  const washes: ReadonlyArray<readonly [number, number, number, string]> = [
    [W * 0.18, H * 0.16, 760, p.accent],
    [W * 0.88, H * 0.42, 700, p.blue],
    [W * 0.5, H * 0.92, 800, p.pink],
  ];
  for (const [x, y, r, c] of washes) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, p.bg);
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  // a few soap bubbles: a glowing rim and one highlight
  const bubbles: ReadonlyArray<readonly [number, number, number]> = [[880, 1400, 140], [700, 1700, 60], [520, 1590, 30], [160, 1640, 70], [330, 1735, 36]];
  for (const [x, y, r] of bubbles) {
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 5;
    ctx.strokeStyle = p.accent;
    ctx.shadowColor = p.accent;
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = p.ice;
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.38, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = p.muted;
  ctx.font = `600 44px ${p.body}`;
  ctx.fillText(BRAND, 96, 170);
  ctx.fillStyle = p.ink;
  fit(ctx, title, W - 192, 96, p.font);
  ctx.fillText(title, 96, 300);

  let y = 560;
  lines.slice(0, 4).forEach((l, i) => {
    ctx.save();
    if (i === 0) {
      ctx.fillStyle = p.ice;
      ctx.shadowColor = p.accent;
      ctx.shadowBlur = 40;
      fit(ctx, l.value, W - 192, 260, p.font);
    } else {
      ctx.fillStyle = p.ink;
      fit(ctx, l.value, W - 192, 150, p.font);
    }
    ctx.fillText(l.value, 96, y);
    ctx.restore();
    ctx.fillStyle = p.muted;
    ctx.font = `600 44px ${p.body}`;
    ctx.fillText(l.label, 100, y + 64);
    y += i === 0 ? 300 : 230;
  });

  ctx.fillStyle = p.muted;
  ctx.font = `600 40px ${p.body}`;
  ctx.fillText(SITE, 96, H - 110);
}

/** Reads the Night Scan tokens (always the dark scope, so a card looks the same whatever the screen's theme) and the fonts. */
function readPalette(doc: Document): Palette {
  const probe = doc.createElement("div");
  probe.setAttribute("data-theme", "scan");
  probe.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden";
  doc.body.appendChild(probe);
  const css = getComputedStyle(probe);
  const get = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const palette: Palette = {
    bg: get("--scan-bg", "black"),
    ink: get("--scan-ink", "white"),
    muted: get("--scan-muted", "gray"),
    accent: get("--scan-accent", "cyan"),
    blue: get("--scan-blue", "blue"),
    pink: get("--scan-pink", "pink"),
    ice: get("--scan-ice", "white"),
    font: get("--font-anybody", "sans-serif"),
    body: get("--font-figtree", "sans-serif"),
  };
  probe.remove();
  return palette;
}

/** Makes the PNG on this device. Nothing leaves it. */
export async function renderShareCard(w: Pick<Wrapped, "share" | "title">, doc: Document = document): Promise<Blob | null> {
  const lines = shareLines(w);
  if (lines.length === 0) return null;
  const palette = readPalette(doc);
  try {
    await Promise.all([doc.fonts.load(`700 100px ${palette.font}`), doc.fonts.load(`600 44px ${palette.body}`)]);
  } catch {
    // a font that will not load falls back to the system one
  }
  const canvas = doc.createElement("canvas");
  canvas.width = CARD.width;
  canvas.height = CARD.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawShareCard(ctx as unknown as Ctx, w.title, lines, palette);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

export type ShareResult = "shared" | "saved" | "cancelled" | "failed";

/** The phone's share sheet when it can share a file, otherwise a download. */
export async function shareOrSave(blob: Blob, filename: string, nav: Navigator = navigator, doc: Document = document): Promise<ShareResult> {
  const file = new File([blob], filename, { type: "image/png" });
  try {
    if (typeof nav.canShare === "function" && nav.canShare({ files: [file] }) && typeof nav.share === "function") {
      await nav.share({ files: [file], title: BRAND });
      return "shared";
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = doc.createElement("a");
    a.href = url;
    a.download = filename;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return "saved";
  } catch {
    return "failed";
  }
}
