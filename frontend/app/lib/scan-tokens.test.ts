import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { composite, contrastRatio, type Hex } from "../landing/atmosphere/palette";

/**
 * Night Scan colour contract (renovation plan 3.2, rule 7). The tokens are read from app/tokens.css, so the CSS and
 * the test cannot drift apart. Every text token must reach 4.5:1 on every surface token, in both themes, and
 * the neon recipe must stay readable with its own glow behind it.
 */

const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");

function block(selectorStart: string): Record<string, string> {
  const at = css.indexOf(selectorStart);
  if (at < 0) throw new Error(`no ${selectorStart} block in tokens.css`);
  const open = css.indexOf("{", at);
  const close = css.indexOf("\n}", open);
  const out: Record<string, string> = {};
  for (const m of css.slice(open + 1, close).matchAll(/--scan-([a-z-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const THEMES = { dark: block('\n[data-theme="scan"],'), light: block('\n[data-theme="scan-day"],') };
const hex = (theme: keyof typeof THEMES, name: string): Hex => {
  const v = THEMES[theme][name];
  if (!/^#[0-9a-f]{6}$/i.test(v ?? "")) throw new Error(`--scan-${name} in ${theme} is not a plain hex: ${v}`);
  return v as Hex;
};

const SURFACES = ["bg", "deep", "surface", "raised"] as const;
const TEXT = ["ink", "muted", "accent", "ice", "watch", "urgent", "sleep", "mood", "water", "move", "cycle", "fitness"] as const;
// Pink, the electric blue and the hot pink never carry text or status; pink is checked as a mark (3:1) below.

describe("scan tokens", () => {
  for (const theme of ["dark", "light"] as const) {
    describe(theme, () => {
      for (const surface of SURFACES) {
        for (const token of TEXT) {
          // The light theme's ice is its neon word fill, an ink: it only needs to read, so it is held to the same bar.
          it(`${token} reads on ${surface} (4.5:1)`, () => {
            expect(contrastRatio(hex(theme, token), hex(theme, surface))).toBeGreaterThanOrEqual(4.5);
          });
        }
      }
      it("text on the primary button reads (4.5:1)", () => {
        expect(contrastRatio(hex(theme, "on-accent"), hex(theme, "accent"))).toBeGreaterThanOrEqual(4.5);
      });
      it("pink and the gap ring are visible as marks (3:1) on the surface", () => {
        expect(contrastRatio(hex(theme, "pink"), hex(theme, "surface"))).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(hex(theme, "gap"), hex(theme, "surface"))).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(hex(theme, "blue"), hex(theme, "surface"))).toBeGreaterThanOrEqual(3);
      });
      it("the focus ring (accent) is at least 3:1 on every surface", () => {
        for (const surface of SURFACES) expect(contrastRatio(hex(theme, "accent"), hex(theme, surface))).toBeGreaterThanOrEqual(3);
      });
    });
  }

  it("urgent is a different colour from the accent and from every data colour", () => {
    for (const theme of ["dark", "light"] as const) {
      const urgent = hex(theme, "urgent").toLowerCase();
      for (const t of ["accent", "watch", "sleep", "mood", "water", "move", "cycle", "fitness", "pink"]) expect(hex(theme, t).toLowerCase()).not.toBe(urgent);
    }
  });

  it("neon words stay readable with the glow behind them (large text, 3:1)", () => {
    const glow = THEMES.dark.glow;
    const layers = [...glow.matchAll(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/g)];
    expect(layers.length).toBeGreaterThanOrEqual(2);
    const bg = hex("dark", "bg");
    const accent = hex("dark", "accent");
    // The nearest layer is the brightest halo a glyph edge can sit on; take it at full strength as the worst case.
    const nearest = Math.max(...layers.map((m) => Number(m[4])));
    expect(contrastRatio(hex("dark", "ice"), composite(bg, accent, nearest))).toBeGreaterThanOrEqual(3);
  });

  it("light theme has no glow and no aurora", () => {
    expect(THEMES.light.glow).toBe("none");
    expect(THEMES.light.aurora).toBe("0");
  });

  it("the aurora is calm (0.35 at most) and text stays readable at its brightest point, for each of its three washes", () => {
    const peak = Number(THEMES.dark.aurora);
    expect(peak).toBeLessThanOrEqual(0.35);
    for (const wash of ["accent", "blue", "pink"]) {
      const ground = composite(hex("dark", "bg"), hex("dark", wash), peak);
      for (const text of ["ink", "muted", "accent"]) expect(contrastRatio(hex("dark", text), ground), `${text} over ${wash}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

/* ---- colour-blind separation of the six signal colours, in their fixed order ---- */

type V3 = [number, number, number];
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toLinear = (h: string): V3 => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)) as V3;
// Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB.
const SIM: Record<string, number[][]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
};
function oklab([r, g, b]: V3): V3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const deltaE = (a: string, b: string, kind: string) => {
  const sim = (h: string) => {
    const c = toLinear(h);
    return oklab(SIM[kind].map((row) => Math.min(1, Math.max(0, row[0] * c[0] + row[1] * c[1] + row[2] * c[2])) ) as V3);
  };
  const x = sim(a);
  const y = sim(b);
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

/** The fixed order a chart uses for its series; the colour follows the signal, never its rank. */
const ORDER = ["mood", "water", "fitness", "cycle", "sleep", "move"] as const;

describe("signal colours", () => {
  for (const theme of ["dark", "light"] as const) {
    it(`${theme}: neighbours differ by 15+ in full colour and 6+ for every common colour blindness`, () => {
      for (let i = 0; i < ORDER.length - 1; i++) {
        const a = hex(theme, ORDER[i]);
        const b = hex(theme, ORDER[i + 1]);
        expect(deltaE(a, b, "normal"), `${ORDER[i]} / ${ORDER[i + 1]}`).toBeGreaterThanOrEqual(15);
        for (const kind of ["protan", "deutan", "tritan"]) expect(deltaE(a, b, kind), `${ORDER[i]} / ${ORDER[i + 1]} ${kind}`).toBeGreaterThanOrEqual(6);
      }
    });
  }
});
