"use client";

// ScanChart, Constellation and BodyScan: the three ways Night Scan draws data. Plan 3.10 rules are built in: a gap is a break
// with a dashed bridge, "your usual" is a soft band, a link is dashed while tested and solid once earned, and every drawing has a text twin.

import { motion } from "motion/react";
import { useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import { againstUsual, buildChart, formatReading, nearestIndex, summarise, type ChartPoint, type Usual } from "../../app/lib/scan-chart";
import { labelSide } from "../../app/lib/scan-constellation";
import { DURATION, EASE_SCAN, EASE_SETTLE } from "../../app/lib/scan-motion";
import { catenaryLinks, linkCount2D, type Link2D } from "./world/catenary2d";
import { chainRow, type ChainSpec } from "./world/chainState";
import { useScan } from "./Root";

const SIGNAL = {
  sleep: "var(--scan-sleep)",
  mood: "var(--scan-mood)",
  water: "var(--scan-water)",
  move: "var(--scan-move)",
  cycle: "var(--scan-cycle)",
  fitness: "var(--scan-fitness)",
  accent: "var(--scan-accent)",
} as const;
export type SignalName = keyof typeof SIGNAL;

/** Animation is for people who have not asked for less: not reduced, not paused. */
function useCalm(): boolean {
  // useSyncExternalStore hydrates with the server's answer (motion on) and then follows the browser, so a person who asked
  // for reduced motion never causes a hydration mismatch (the first render has no way to know the preference on the server).
  const reduced = useSyncExternalStore(subscribeReduced, readReduced, () => false);
  const { paused } = useScan();
  return !reduced && !paused;
}
const REDUCED = "(prefers-reduced-motion: reduce)";
const readReduced = () => window.matchMedia(REDUCED).matches;
function subscribeReduced(on: () => void) {
  const q = window.matchMedia(REDUCED);
  q.addEventListener("change", on);
  return () => q.removeEventListener("change", on);
}

const BOX = { width: 320, height: 150, padX: 12, padY: 14 };

/** One question as the title, one series, the person's usual as a band, gaps as gaps. Scrub with a finger, a pointer or the arrow keys. */
export function ScanChart({ title, points, unit, usual = null, signal = "accent" }: { title: string; points: ChartPoint[]; unit: string; usual?: Usual | null; signal?: SignalName }) {
  const calm = useCalm();
  const geo = buildChart(points, BOX, usual);
  const [active, setActive] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const color = SIGNAL[signal];
  const summary = summarise(title, points, unit, usual);

  const at = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svg.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    setActive(nearestIndex(((e.clientX - rect.left) / rect.width) * BOX.width, geo.xs));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1) + (e.key === "ArrowRight" ? 1 : -1))));
  };

  const shown = active === null ? null : points[active];
  const baseline = BOX.height - BOX.padY;
  return (
    <figure className="sc-chart" style={{ margin: 0 }}>
      <figcaption className="sc-chart-title">{title}</figcaption>
      <svg
        ref={svg}
        viewBox={`0 0 ${BOX.width} ${BOX.height}`}
        role="group"
        aria-label={summary}
        tabIndex={0}
        onPointerMove={at}
        onPointerDown={at}
        onPointerLeave={() => setActive(null)}
        onKeyDown={key}
        onBlur={() => setActive(null)}
      >
        {geo.band && <rect x={BOX.padX} width={BOX.width - BOX.padX * 2} y={geo.band.y} height={geo.band.height} rx="4" fill="var(--scan-accent)" opacity="0.08" />}
        <line x1={BOX.padX} x2={BOX.width - BOX.padX} y1={baseline} y2={baseline} stroke="var(--scan-line)" />
        {geo.bridges.map((d, i) => (
          <path key={`b${i}`} d={d} fill="none" stroke="var(--scan-gap)" strokeWidth="1.5" strokeDasharray="3 4" />
        ))}
        {geo.segments.map((d, i) => (
          <motion.path key={`s${i}`} d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" initial={calm ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: DURATION.sweep, ease: EASE_SCAN, delay: i * 0.1 }} />
        ))}
        {geo.dots.map((p, i) => (
          <circle key={`d${i}`} cx={p.x} cy={p.y} r="3" fill={color} />
        ))}
        {active !== null && (
          <g>
            <line x1={geo.xs[active]} x2={geo.xs[active]} y1={BOX.padY} y2={baseline} stroke="var(--scan-line-strong)" />
            {geo.ys[active] === null ? (
              <circle cx={geo.xs[active]} cy={BOX.height / 2} r="6" fill="none" stroke="var(--scan-gap)" strokeWidth="1.5" strokeDasharray="3 3" />
            ) : (
              <circle cx={geo.xs[active]} cy={geo.ys[active] as number} r="5" fill="var(--scan-bg)" stroke={color} strokeWidth="2" />
            )}
          </g>
        )}
      </svg>
      <p className="sc-chart-readout" aria-live="polite" data-private>
        {shown ? (
          <>
            <b>{shown.label}</b>: {formatReading(shown.value, unit)}
            {shown.value !== null && `, ${againstUsual(shown.value, usual)}`}
          </>
        ) : (
          "Touch or move along the line to read a day."
        )}
      </p>
    </figure>
  );
}

export type ConstellationNode = { id: string; label: string; x: number; y: number; signal: SignalName; gap?: boolean };
/** `earned` is a full steel chain; otherwise `held` of `guesses` scored guesses (none yet: a thin thread, plan 3.11). */
export type ConstellationLink = { from: string; to: string; earned: boolean; held?: number; guesses?: number };

const W = 320;
const H = 200;
const R = 19;
/** Link size in the 2D chain: a ring is a full stadium, a bar is the same link seen edge-on. */
const LINK = { length: 9, width: 5.4, wire: 1.6, pitch: 5.6 };

/** A link runs from bubble edge to bubble edge, so it never shows through a translucent bubble. */
function trim(a: { x: number; y: number }, b: { x: number; y: number }, by: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return [{ x: a.x + (dx / len) * by, y: a.y + (dy / len) * by }, { x: b.x - (dx / len) * by, y: b.y - (dy / len) * by }] as const;
}

function chainOf(l: ConstellationLink, total: number): ChainSpec {
  const guesses = l.guesses ?? 0;
  const held = l.held ?? 0;
  if (l.earned) return { a: l.from, b: l.to, form: "full", forged: total, total, held, guesses };
  if (guesses > 0) return { a: l.from, b: l.to, form: "forming", forged: Math.min(total - 1, held), total, held, guesses };
  return { a: l.from, b: l.to, form: "thread", forged: 0, total, held, guesses };
}

/** One 2D link: steel (a metallic gradient with a 1 px highlight) or a ghost outline. Alternate links are turned edge-on. */
function LinkShape({ at, steel, gradient }: { at: Link2D; steel: boolean; gradient: string }) {
  const ring = at.kind === "ring";
  const w = ring ? LINK.width : LINK.wire * 1.6;
  const x = -LINK.length / 2;
  return (
    <g transform={`translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) rotate(${at.angle.toFixed(1)})`}>
      {steel ? (
        <>
          <rect x={x} y={-w / 2} width={LINK.length} height={w} rx={w / 2} fill="none" stroke={`url(#${gradient})`} strokeWidth={LINK.wire} />
          <rect x={x + 0.6} y={-w / 2 + 0.5} width={LINK.length - 1.2} height={w - 1} rx={(w - 1) / 2} fill="none" stroke="var(--scan-hi)" strokeWidth="0.35" opacity="0.7" />
        </>
      ) : (
        <rect x={x} y={-w / 2} width={LINK.length} height={w} rx={w / 2} fill="none" stroke="var(--scan-accent)" strokeWidth="0.8" opacity="0.55" className="sc-ghost" />
      )}
    </g>
  );
}

/**
 * Signal bubbles and the links between them: the same picture as the 3D world (plan 3.10, 3.11). A bubble is a soap-film rim around a pastel core;
 * a link is a thin thread while it is only an association, a forming chain (one steel link per guess that held, the rest ghost links) while
 * it is being tested, and a full steel chain once earned. A gap is a dashed ring and no chain ever attaches to it.
 */
export function Constellation({ nodes, links }: { nodes: ConstellationNode[]; links: ConstellationLink[] }) {
  const calm = useCalm();
  const uid = useId().replace(/:/g, "");
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pos = (n: ConstellationNode) => ({ x: (n.x / 100) * W, y: (n.y / 100) * H });
  const placed = nodes.map((n) => ({ ...n, ...pos(n) }));
  const wording = (id: string) => byId.get(id)?.label ?? id;
  const drawn = links.flatMap((l) => {
    const a = byId.get(l.from);
    const b = byId.get(l.to);
    if (!a || !b || a.gap || b.gap) return [];
    const [p, q] = trim(pos(a), pos(b), R + 1);
    const total = linkCount2D(p, q, LINK.pitch);
    return [{ l, p, q, total, spec: chainOf(l, total) }];
  });
  const words = drawn.map((d) => chainRow(wording, d.spec));
  return (
    <figure style={{ margin: 0 }}>
      <div className="sc-constellation" role="img" aria-label={`Connections: ${words.join(". ") || "none yet"}.`}>
        {placed.map((n) => (
          <span
            key={n.id}
            className={n.gap ? "sc-soap sc-soap-gap" : "sc-soap"}
            style={{ left: `${(n.x / W) * 100}%`, top: `${(n.y / H) * 100}%`, width: `${((R * 2) / W) * 100}%`, ["--sig" as string]: SIGNAL[n.signal] }}
            aria-hidden="true"
          />
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <defs>
            <linearGradient id={`sc-steel-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--scan-steel-hi)" }} />
              <stop offset="0.5" style={{ stopColor: "var(--scan-steel-mid)" }} />
              <stop offset="1" style={{ stopColor: "var(--scan-steel-lo)" }} />
            </linearGradient>
          </defs>
          {drawn.map(({ p, q, total, spec }, i) => {
            if (spec.form === "thread") return <path key={i} d={`M${p.x} ${p.y} Q${(p.x + q.x) / 2} ${(p.y + q.y) / 2 + 6} ${q.x} ${q.y}`} fill="none" stroke="var(--scan-muted)" strokeWidth="0.9" opacity="0.7" />;
            const chain = catenaryLinks(p, q, total);
            const ghostFrom = Math.ceil(spec.forged / 2);
            const ghostTo = total - Math.floor(spec.forged / 2);
            return (
              <g key={i} className={spec.form === "full" ? "sc-chain-earned" : "sc-chain-forming"}>
                {chain.map((at, k) => (
                  <LinkShape key={k} at={at} gradient={`sc-steel-${uid}`} steel={spec.form === "full" || k < ghostFrom || k >= ghostTo} />
                ))}
                {spec.form === "full" && calm && <circle r="2.2" fill="var(--scan-ice)" className="sc-glint" style={{ offsetPath: `path("${chain.map((c, k) => `${k ? "L" : "M"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ")}")` }} />}
              </g>
            );
          })}
          {placed.map((n) => {
            const above = labelSide(n, placed, links) === "above";
            return (
              <text key={n.id} className="sc-label-halo" x={n.x} y={above ? n.y - R - 8 : n.y + R + 15} textAnchor="middle" fontSize="11" fill={n.gap ? "var(--scan-muted)" : "var(--scan-ink)"}>
                {n.label}
                {n.gap ? ", no data" : ""}
              </text>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

export type OrganPoint = { id: string; label: string; x: number; y: number; state: "data" | "watch" | "gap" };
const STATE_WORD = { data: "has recent data", watch: "worth a look", gap: "no recent data" } as const;

// One half of the general body, drawn with smooth curves (right side; the left is its mirror). Open for the outline, closed for the fill.
const HALF =
  "M107 46 C108 54 109 58 112 61 C122 63 134 65 142 70 C148 74 151 82 151 93 C152 112 154 128 155 144 C156 160 160 176 162 192 C163 200 164 206 162 212 C160 220 156 222 154 216 C152 208 150 198 148 188 C147 172 143 156 141 140 C139 124 137 108 134 97 C133 112 131 126 129 140 C128 150 130 158 132 168 C134 178 134 190 132 200 C130 232 128 262 126 290 C125 306 125 316 126 326 C128 332 126 336 118 336 L106 336 C104 336 103 332 103 326 C103 316 102 300 103 288 C103 262 102 236 100 212";
const HALF_CLOSED = `${HALF} L100 46 Z`;
// Soft inner detail: collarbone, rib line and waist, drawn once for the right side.
const DETAIL = "M112 63 C118 66 126 67 134 66 M108 92 C118 98 126 102 131 108 M104 150 C112 152 120 152 129 150";

/** A wireframe of the general body model with organ points. A point with no recent data is dim with a dashed ring. */
export function BodyScan({ organs }: { organs: OrganPoint[] }) {
  const calm = useCalm();
  const gradient = `sc-scan-${useId().replace(/:/g, "")}`;
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox="0 0 200 340" width="100%" style={{ maxHeight: "26rem" }} role="img" aria-label={`Body scan: ${organs.map((o) => `${o.label} ${STATE_WORD[o.state]}`).join(", ")}.`}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--scan-accent)", stopOpacity: 0 }} />
            <stop offset="0.85" style={{ stopColor: "var(--scan-accent)", stopOpacity: 0.28 }} />
            <stop offset="1" style={{ stopColor: "var(--scan-ice)", stopOpacity: 0.8 }} />
          </linearGradient>
        </defs>
        <clipPath id={`${gradient}-clip`}>
          <path d={HALF_CLOSED} />
          <path d={HALF_CLOSED} transform="translate(200 0) scale(-1 1)" />
          <ellipse cx="100" cy="30" rx="14" ry="17" />
        </clipPath>
        <g clipPath={`url(#${gradient}-clip)`} aria-hidden="true">
          <rect x="40" y="10" width="120" height="330" style={{ fill: "var(--scan-accent)", opacity: 0.07 }} />
          {Array.from({ length: 24 }, (_, i) => (
            <line key={i} x1="40" x2="160" y1={20 + i * 14} y2={20 + i * 14} stroke="var(--scan-accent)" strokeWidth="0.6" opacity="0.22" />
          ))}
        </g>
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <g transform="translate(1.5 0)" stroke="var(--scan-pink)" strokeWidth="1" opacity="0.45">
            <ellipse cx="100" cy="30" rx="14" ry="17" />
            <path d={HALF} />
            <path d={HALF} transform="translate(200 0) scale(-1 1)" />
          </g>
          <g stroke="var(--scan-accent)" strokeWidth="1.5">
            <ellipse cx="100" cy="30" rx="14" ry="17" />
            <path d={HALF} />
            <path d={HALF} transform="translate(200 0) scale(-1 1)" />
          </g>
          <g stroke="var(--scan-accent)" strokeWidth="0.8" opacity="0.5">
            <path d={DETAIL} />
            <path d={DETAIL} transform="translate(200 0) scale(-1 1)" />
          </g>
        </g>
        {organs.map((o) => (
          <g key={o.id} opacity={o.state === "gap" ? 0.55 : 1}>
            <circle cx={o.x} cy={o.y} r="7" fill={o.state === "gap" ? "none" : "color-mix(in srgb, var(--scan-accent) 25%, transparent)"} stroke={o.state === "watch" ? "var(--scan-watch)" : o.state === "gap" ? "var(--scan-gap)" : "var(--scan-accent)"} strokeWidth="1.5" strokeDasharray={o.state === "gap" ? "2.5 3" : undefined} />
            <text x={o.x + 12} y={o.y + 4} fontSize="9" fill="var(--scan-ink)" stroke="var(--scan-surface)" strokeWidth="3" paintOrder="stroke">{o.label}</text>
          </g>
        ))}
        {calm && <motion.rect x="30" width="140" height="40" className="sc-body-scanline" style={{ fill: `url(#${gradient})` }} initial={{ y: -40, opacity: 1 }} animate={{ y: 330, opacity: [1, 1, 0] }} transition={{ duration: DURATION.sweep * 1.6, ease: EASE_SETTLE }} />}
      </svg>
    </figure>
  );
}
