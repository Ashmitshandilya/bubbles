/**
 * The CSS for the painted skies: the story's cross-faded layers and the calm page (reduced motion) use the same
 * colours. No DOM, so it is unit-tested in node.
 */
import { COPY_ZONE, SKY_MID_STOP, hexToRgb, sampleSky, skyCss, type ChapterPalette, type Scrim, type SkyStops } from "./palette";

/* ---------------------------------------------------------------------- the example cycle day */

/** Day (0..28, fractional) at the middle of each phase band: period 1-5, follicular 6-13, ovulation 14-16, luteal 17-28. */
const PHASE_CENTRES = [2.5, 9, 14.5, 22] as const;

/**
 * Where on the four-phase scale (0 period .. 3 luteal, see `phaseColorAt`) the example day is: each
 * phase colour peaks at its own centre and neighbours mix in between. Clamps outside the cycle.
 */
export function phaseMixAtDay(day: number): number {
  const d = Number.isFinite(day) ? day : 0;
  if (d <= PHASE_CENTRES[0]) return 0;
  for (let i = 1; i < PHASE_CENTRES.length; i += 1) {
    if (d <= PHASE_CENTRES[i]) return i - 1 + (d - PHASE_CENTRES[i - 1]) / (PHASE_CENTRES[i] - PHASE_CENTRES[i - 1]);
  }
  return PHASE_CENTRES.length - 1;
}

/* ---------------------------------------------------------------------- CSS */

/** `rgb(r g b / a)` for a scrim, `transparent` for none. */
function scrimCss(s: Scrim | null): string {
  if (!s || s.alpha <= 0) return "transparent";
  const [r, g, b] = hexToRgb(s.color);
  return `rgb(${r} ${g} ${b} / ${Math.round(Math.min(1, s.alpha) * 1000) / 1000})`;
}

/** A sky as a CSS gradient: OKLab (modern browsers) or plain sRGB (the fallback behind an `@supports`). */
export const skyGradient = (s: SkyStops, oklab: boolean) =>
  oklab ? skyCss(s) : `linear-gradient(${s.top} 0%, ${s.mid} ${SKY_MID_STOP * 100}%, ${s.horizon} 100%)`;

/** The sky restricted to the copy zone: three samples, so a page that stretches it over a whole chapter keeps every pixel tested. */
function calmStops(sky: SkyStops): SkyStops {
  const mid = (COPY_ZONE.from + COPY_ZONE.to) / 2;
  return { top: sampleSky(sky, COPY_ZONE.from), mid: sampleSky(sky, mid), horizon: sampleSky(sky, COPY_ZONE.to) };
}

const washed = (scrim: Scrim | null, gradient: string) => {
  if (!scrim) return gradient;
  const wash = scrimCss(scrim);
  return `linear-gradient(${wash}, ${wash}), ${gradient}`;
};

/** Background of one chapter on the calm page: its scrim (if any) over its sky. */
export const calmBackground = (p: Pick<ChapterPalette, "sky" | "scrim">, oklab: boolean) => washed(p.scrim, skyGradient(calmStops(p.sky), oklab));

/** Background of one full-screen sky layer in the story. */
export const layerBackground = (p: Pick<ChapterPalette, "sky" | "scrim">, oklab: boolean) => washed(p.scrim, skyGradient(p.sky, oklab));
