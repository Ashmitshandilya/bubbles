"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { BubblesFigure } from "../BubblesFigure";
import { HOP_LIFT, STAGE, type PoseName, type Stand } from "./stage";
import { feelAt, feelBand, type FeelBand } from "./feel";
import { CHAPTER_INDEX, NEVER, easeInOut, hopT, isLead, lerp, onStoryFrame, range, rectOf, say, story, trackSpeed } from "./store";

/**
 * The host of the story: the illustrated Bubbles, placed on the stage every frame.
 *
 * Behaviour, in priority order (later wins): chapter pose and gaze, travel (flying, the carry hop, walking the memory
 * road), mirroring the cycle's inner weather and the body system on show, dozing off when the page is left alone,
 * perking up at the start buttons, popped bubbles, being stroked, and the boop.
 */

const VIEW_W = 360;
const VIEW_H = 520;
const FIGURE_H = 443; // horn tip (y 63) to hooves (y 506) inside the viewBox
const PELVIS_Y = 426; // pelvis line inside the viewBox
const PELVIS_X = 175;
const HOOF_BELOW_PELVIS = 80; // viewBox units

/** What she does for each body system, in the order of SystemLabels. */
const SYSTEM_ACTS: ReadonlyArray<{ pose: Pose; mood: string; heart?: boolean }> = [
  { pose: "think", mood: "calm" },
  { pose: "present", mood: "calm" },
  { pose: "cheer", mood: "happy", heart: true },
  { pose: "idle", mood: "sleepy" },
  { pose: "present", mood: "happy" },
  { pose: "idle", mood: "soft" },
];
/** Pixels of back-and-forth over her, within a second, that count as a stroke. */
const PET_PX = 220;

type Pose = "idle" | "wave" | "point" | "present" | "think" | "cheer" | "surprised" | "fly";
type Vars = CSSProperties & Record<`--${string}`, string | number>;

function figurePose(name: PoseName): { pose: Pose; face: number } {
  switch (name) {
    case "pointA":
      return { pose: "point", face: 1 };
    case "pointB":
      return { pose: "point", face: -1 };
    case "lookBack":
      return { pose: "idle", face: -1 };
    case "sit":
      return { pose: "idle", face: 0 };
    case "wave":
    case "present":
    case "think":
    case "cheer":
    case "surprised":
    case "fly":
      return { pose: name, face: 0 };
    default:
      return { pose: "idle", face: 0 };
  }
}

const MOOD: Record<Pose, string> = {
  idle: "calm", wave: "happy", point: "calm", present: "happy", think: "calm", cheer: "happy", surprised: "surprised", fly: "calm",
};

/* Heart burst from the horn tip: six hearts and two sparkles, fanned out. */
/** How many sparkles the trail reuses. */
const GLITTER = 14;

const SPARKS = Array.from({ length: 8 }, (_, k) => {
  const spread = (k / 7) * 2 - 1;
  return {
    heart: k < 6,
    dx: Math.round(spread * 46),
    dy: -60 - Math.round(Math.abs(Math.sin(k * 1.7)) * 36),
    r: Math.round(spread * 15),
    d: (k % 4) * 40,
  };
});

export function BubblesHost() {
  const wrap = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const sparks = useRef<HTMLDivElement>(null);
  const trail = useRef<HTMLDivElement>(null);
  const boopAt = useRef(NEVER);
  const hovered = useRef(false);
  const stroke = useRef({ x: 0, travelled: 0, since: 0, petAt: NEVER });

  useEffect(() => {
    const start = performance.now();
    const sim = { x: 0, y: 0, h: 0, init: false, face: 1, lean: 0, vx: 0 };
    let lastSystem = -1;
    let popAt = NEVER;
    let popped = 0;
    let dizzyAt = NEVER;
    let wasDizzy = false;
    let lastPose = "";
    let lastMood = "";
    let lastWag = "";
    let lastWalk = "";
    let lastSleep = "";
    let lastFace = 0;
    let lastShow = "";
    let glitterAt = 0;
    let glitterNext = 0;
    let lastBox = "";
    // travel one-shots
    let lastHop = 0;
    let whee = false;
    let landAt = 0;
    // inner weather
    let lastBand: FeelBand | "" = "";
    let happyUntil = 0;
    // wind in the mane (spring)
    let lastY = story.y;
    let wind = 0;
    let windV = 0;
    let lastWind = 0;
    // forty winks
    let lastActive = start;
    let lastPx = story.pointer.x;
    let lastPy = story.pointer.y;
    let wasSleepy = false;
    let wakeAt = -10000;
    let saidWake = false;
    // start buttons
    let cta: Element | null = null;
    let ctaAt = -10000;
    let ctaTimer = 0;

    const root = document.querySelector<HTMLElement>(".cw");
    const onOver = (event: Event) => {
      const button = (event.target as Element | null)?.closest?.(".cw-btn--hot") ?? null;
      if (!button) return;
      window.clearTimeout(ctaTimer);
      if (cta !== button) ctaAt = performance.now();
      cta = button;
    };
    const onOut = (event: Event) => {
      const button = (event.target as Element | null)?.closest?.(".cw-btn--hot");
      if (!button) return;
      window.clearTimeout(ctaTimer);
      ctaTimer = window.setTimeout(() => {
        cta = null;
      }, 120);
    };
    root?.addEventListener("pointerover", onOver);
    root?.addEventListener("focusin", onOver);
    root?.addEventListener("pointerout", onOut);
    root?.addEventListener("focusout", onOut);

    const burst = (one: boolean, big: boolean) => {
      const el = sparks.current;
      if (!el) return;
      el.dataset.burst = el.dataset.burst === "a" ? "b" : "a";
      el.toggleAttribute("data-one", one);
      el.toggleAttribute("data-big", big);
    };
    const onBoop = (event: Event) => {
      const n = (event as CustomEvent<number>).detail ?? 1;
      lastActive = performance.now();
      burst(false, n % 5 === 0);
    };
    const onSpark = () => burst(true, false);
    // Taps and key presses are activity too (they neither scroll nor move a pointer).
    const onActivity = () => {
      lastActive = performance.now();
    };
    const onPop = () => {
      popAt = lastActive = performance.now();
      popped += 1;
      if (popped === 1) say("Pop! Do that again.", 2000);
      else if (popped % 5 === 0) {
        say(`${popped} popped. You're good at this.`, 2400);
        burst(false, true);
      }
    };
    window.addEventListener("bubbles:pop", onPop);
    window.addEventListener("bubbles:boop", onBoop);
    window.addEventListener("bubbles:spark", onSpark);
    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity);

    /** Where a chapter's choreography puts her, in px. Page elements (the seat, the hub, the orbit) win over screen spots. */
    const spot = (r: Stand) => {
      const vw = story.vw;
      const vh = story.vh;
      let tall = r.tall * vh;
      const el = r.at ? root?.querySelector(`[data-stand="${r.at}"]`) : null;
      if (el) {
        const box = rectOf(el);
        if (box.width > 0) {
          // In the finale she stands on the floor of her space, and is never taller than it.
          if (r.at === "finale") {
            // On a short screen the footer can leave her no room: better gone than tiny.
            tall = box.height < 90 ? 0 : Math.min(tall, box.height);
            return { x: box.left + box.width / 2, y: box.bottom - tall * 0.18, tall };
          }
          // The orbit seats her on today's pearl at the top; the hub and the seat hold her in their middle.
          const y = r.at === "orbit" ? box.top + tall * 0.05 : box.top + box.height / 2 + tall * 0.28;
          return { x: box.left + box.width / 2, y, tall };
        }
      }
      return { x: ((r.x + 1) / 2) * vw, y: ((1 - r.y) / 2) * vh, tall };
    };

    const stop = onStoryFrame((dt) => {
      const w = wrap.current;
      const f = figure.current;
      const svg = f?.querySelector<SVGSVGElement>("svg");
      if (!w || !f || !svg) return;
      const now = performance.now();
      const i = story.current;
      const j = Math.min(i + 1, STAGE.length - 1);
      const t = easeInOut(story.blend);
      const A = STAGE[i](story.chapters[i].p, story.mobile);
      const B = STAGE[j](story.chapters[j].p, story.mobile);
      const lead = t < 0.5 ? A : B;
      const h = hopT();
      const hopChapter = i === CHAPTER_INDEX.track;
      const stiff = lerp(A.stiff ?? 0, B.stiff ?? 0, t);

      /* ── Where to stand, and how big ── */
      const a = spot(A);
      const b = spot(B);
      const lift = HOP_LIFT[story.mobile ? "mobile" : "desktop"];
      const arc = (u: number) => (hopChapter ? 4 * u * (1 - u) : 0);
      const gx = a.x + (b.x - a.x) * t + lift[0] * story.vw * arc(t);
      const gy = a.y + (b.y - a.y) * t + lift[1] * story.vh * arc(t);
      // The carry-hop route, published for TravelRoutes.
      const hop = story.hop;
      if (hopChapter && (story.chapters[i].p > 0.86 || story.blend > 0)) {
        const n = hop.n - 1;
        for (let k = 0; k <= n; k += 1) {
          const u = k / n;
          hop.pts[k * 2] = a.x + (b.x - a.x) * u + lift[0] * story.vw * arc(u);
          hop.pts[k * 2 + 1] = a.y + (b.y - a.y) * u + lift[1] * story.vh * arc(u);
        }
        hop.head = story.blend > 0 ? t : 0;
        hop.dest.x = hop.pts[n * 2];
        hop.dest.y = hop.pts[n * 2 + 1];
        hop.live = true;
      } else {
        hop.live = false;
      }
      const rate = h > 0 && h < 1 ? 12 : 4 + 14 * stiff;
      const k = sim.init ? 1 - Math.exp(-rate * dt) : 1;
      const px = sim.x;
      const py = sim.y;
      sim.x += (gx - sim.x) * k;
      sim.y += (gy - sim.y) * k;
      sim.h += (a.tall + (b.tall - a.tall) * t - sim.h) * (sim.init ? 1 - Math.exp(-6 * dt) : 1);
      // A fresh sprite (first frame) has not travelled: no speed spike, no "fly" flash.
      sim.vx = trackSpeed(sim.vx, sim.init ? px : null, sim.x, dt);
      // Glitter off her mane while she is flying to her next place.
      const speed = sim.init ? Math.hypot(sim.x - px, sim.y - py) / Math.max(dt, 1e-3) : 0;
      sim.init = true;

      /* ── Activity (for forty winks) and scroll speed (for the wind) ── */
      const scrolled = Math.abs(story.y - lastY) > 0.5;
      const pointerMoved = story.pointer.x !== lastPx || story.pointer.y !== lastPy;
      if (scrolled || pointerMoved || cta) lastActive = now;
      lastPx = story.pointer.x;
      lastPy = story.pointer.y;
      const v = (story.y - lastY) / Math.max(dt, 1e-3) / Math.max(1, story.vh);
      lastY = story.y;
      const windTarget = Math.max(-1, Math.min(1, v * 0.35));
      windV += ((windTarget - wind) * 60 - windV * 9) * dt;
      wind += windV * dt;
      if (Math.abs(wind - lastWind) > 0.004) {
        svg.style.setProperty("--wind", wind.toFixed(3));
        lastWind = wind;
      }

      /* ── Pose, facing and mood ── */
      const mapped = figurePose(lead.pose);
      let pose: Pose = mapped.pose;
      // Face what Bubbles is showing; otherwise face toward the middle of the screen.
      let face =
        mapped.face ||
        (lead.turn > 0.15 ? 1 : lead.turn < -0.15 ? -1 : sim.x > story.vw * 0.56 ? -1 : sim.x < story.vw * 0.44 ? 1 : sim.face);
      if (i === 0 && now - start < 3600 && story.chapters[0].p < 0.2) pose = "wave";
      if (story.gaze && i === CHAPTER_INDEX.connect && t < 0.5) {
        pose = "point";
        face = story.gaze.side;
      }
      const walking =
        !story.mobile && i === CHAPTER_INDEX.remember && story.blend < 0.02 && Math.abs(sim.vx) > story.vw * 0.04;
      const travelling = !walking && Math.abs(sim.vx) > story.vw * 0.35;
      if (travelling) {
        pose = "fly";
        face = sim.vx > 0 ? 1 : -1;
      }
      const hopFly = h > 0.02 && h < 0.97;
      if (hopFly) {
        pose = "fly";
        face = sim.vx > 20 ? 1 : sim.vx < -20 ? -1 : sim.face;
      }
      if (walking) {
        pose = "idle";
        face = sim.vx > 0 ? 1 : -1;
      }

      let mood = MOOD[pose];
      // Inner weather: on the ring, Bubbles quietly mirrors how the day felt.
      let wag = "0";
      if (isLead(CHAPTER_INDEX.cycle) && lead.at === "orbit") {
        const m = feelAt(range(story.chapters[CHAPTER_INDEX.cycle].p, 0.04, 0.62) * 27.999);
        const band = feelBand(m);
        if (band === "bright" && lastBand !== "bright") happyUntil = now + 900;
        lastBand = band;
        mood = band === "heavy" ? "soft" : now < happyUntil ? "happy" : "calm";
        wag = band === "bright" ? "1" : "0";
      }
      if (hopFly) mood = "happy";

      // In the body chapter she acts out the system on show.
      const system = isLead(CHAPTER_INDEX.body) ? story.system : -1;
      const act = SYSTEM_ACTS[system];
      if (act) {
        pose = act.pose;
        mood = act.mood;
      }
      if (system !== lastSystem) {
        lastSystem = system;
        if (act?.heart) burst(true, false);
      }

      // Scrolled very fast: she hangs on, and says so once.
      if (Math.abs(v) > 5 && !hopFly) dizzyAt = now;
      if (now - dizzyAt < 700) {
        pose = "surprised";
        mood = "surprised";
        if (!wasDizzy) {
          wasDizzy = true;
          // never around the why question (the first flick from the top lands on it): its words sit right above her head
          if (!["enter", "why"].includes(document.querySelector<HTMLElement>(".cw")?.dataset.active ?? "")) say("Whoa! Hold on to my horn.", 1800);
        }
      }

      // Forty winks: left alone for a while, Bubbles dozes off; any activity wakes it.
      const sleepy =
        now - start > 20000 &&
        now - lastActive > 14000 &&
        document.visibilityState === "visible" &&
        !travelling &&
        !hopFly &&
        !walking;
      if (sleepy) mood = "sleepy";
      if (wasSleepy && !sleepy) {
        wakeAt = now;
        if (!saidWake) {
          saidWake = true;
          say("Oh! I'm up. Just resting my eyes.", 2600);
        }
      }
      wasSleepy = sleepy;
      if (now - wakeAt < 450) {
        pose = "surprised";
        mood = "surprised";
      }

      // Start buttons: Bubbles turns to them, brightens, and cheers in the hero and finale.
      let ctaTarget: { x: number; y: number } | null = null;
      if (cta) {
        const r = rectOf(cta);
        ctaTarget = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        if (!hopFly && !walking) face = ctaTarget.x > sim.x ? 1 : -1;
        mood = "happy";
        if ((isLead(CHAPTER_INDEX.bubbles) || isLead(0)) && now - ctaAt < 650) pose = "cheer";
      }

      // A popped bubble: a jump, then a grin.
      if (now - popAt < 350) {
        pose = "surprised";
        mood = "surprised";
      } else if (now - popAt < 1400) {
        mood = "happy";
      }
      // Being stroked: eyes shut, very pleased.
      if (now - stroke.current.petAt < 1600) {
        pose = "idle";
        mood = "happy";
      }
      const sinceBoop = (now - boopAt.current) / 1000;
      if (sinceBoop < 1.5) {
        pose = "cheer";
        mood = "happy";
      } else if (hovered.current && !sleepy) {
        mood = "happy";
      }
      sim.face = face;
      const leanTarget = walking ? 3 * face : travelling ? Math.max(-12, Math.min(12, (sim.vx / story.vw) * 6)) : 0;
      sim.lean += (leanTarget - sim.lean) * (1 - Math.exp(-5 * dt));

      if (pose !== lastPose) {
        svg.dataset.pose = pose;
        lastPose = pose;
      }
      if (mood !== lastMood) {
        svg.dataset.mood = mood;
        lastMood = mood;
      }
      if (wag !== lastWag) {
        svg.dataset.wag = wag;
        lastWag = wag;
      }
      const walkAttr = walking ? "1" : "0";
      if (walkAttr !== lastWalk) {
        w.dataset.walk = walkAttr;
        lastWalk = walkAttr;
      }
      const sleepAttr = sleepy ? "1" : "0";
      if (sleepAttr !== lastSleep) {
        w.dataset.sleep = sleepAttr;
        lastSleep = sleepAttr;
      }
      if (face !== lastFace) {
        w.style.setProperty("--face", String(face));
        lastFace = face;
      }

      // Carry hop one-shots (forward only).
      if (!whee && lastHop < 0.08 && h >= 0.08) {
        whee = true;
        say("Wheee!", 1400);
      }
      if (lastHop > 0 && lastHop < 0.96 && h >= 0.96) {
        w.dataset.land = "1";
        landAt = now;
      }
      if (landAt && now - landAt > 520) {
        delete w.dataset.land;
        landAt = 0;
      }
      lastHop = h;

      /* ── Eyes: the start button, the pointer, or what Bubbles is presenting ── */
      const headX = sim.x;
      const headY = sim.y - sim.h * 0.66;
      let lx = 0;
      let ly = 0;
      const target = ctaTarget
        ? ctaTarget
        : story.pointer.has && lead.look === "pointer"
          ? { x: ((story.pointer.x + 1) / 2) * story.vw, y: ((1 - story.pointer.y) / 2) * story.vh }
          : story.gaze
            ? { x: ((story.gaze.x + 1) / 2) * story.vw, y: ((1 - story.gaze.y) / 2) * story.vh }
            : null;
      if (target) {
        const dx = target.x - headX;
        const dy = headY - target.y;
        const len = Math.max(60, Math.hypot(dx, dy));
        lx = (dx / len) * face;
        ly = dy / len;
      } else if (lead.look === "up") {
        ly = 0.8;
      }
      svg.style.setProperty("--look-x", lx.toFixed(2));
      svg.style.setProperty("--look-y", ly.toFixed(2));

      /* ── Place the figure: the pelvis point of the drawing sits on the spot ── */
      // The box keeps one size (the tallest she gets) and is only scaled, so moving her never lays the page out again.
      const base = (0.45 * story.vh) / FIGURE_H;
      const box = `${(VIEW_W * base).toFixed(1)}px ${(VIEW_H * base).toFixed(1)}px`;
      if (box !== lastBox) {
        lastBox = box;
        w.style.width = `${(VIEW_W * base).toFixed(1)}px`;
        w.style.height = `${(VIEW_H * base).toFixed(1)}px`;
      }
      const scale = sim.h / FIGURE_H;
      w.style.transform = `translate3d(${sim.x.toFixed(1)}px, ${sim.y.toFixed(1)}px, 0) rotate(${sim.lean.toFixed(2)}deg) scale(${(scale / base).toFixed(4)}) translate(${(-PELVIS_X * base).toFixed(1)}px, ${(-PELVIS_Y * base).toFixed(1)}px)`;
      f.style.transform = `scaleX(${face})`;
      const show = lead.show > 0.5 && sim.h > 20 ? "1" : "0";
      if (show !== lastShow) {
        w.dataset.show = show;
        lastShow = show;
      }

      const now2 = performance.now();
      if (show === "1" && speed > story.vh * 0.45 && now2 - glitterAt > 85 && !story.paused && trail.current) {
        glitterAt = now2;
        const dot = trail.current.children[glitterNext++ % GLITTER] as HTMLElement;
        const at = `${(sim.x - face * 34 * scale + (Math.random() - 0.5) * 70 * scale).toFixed(0)}px, ${(sim.y - (90 + Math.random() * 190) * scale).toFixed(0)}px, 0`;
        // the Web Animations API keeps this off the main thread, and a finished sparkle is left invisible
        dot.animate?.(
          [
            { transform: `translate3d(${at}) scale(0.4) rotate(0deg)`, opacity: 0 },
            { transform: `translate3d(${at}) translate(0px, 8px) scale(1) rotate(45deg)`, opacity: 0.95, offset: 0.2 },
            { transform: `translate3d(${at}) translate(${(-face * 18).toFixed(0)}px, 46px) scale(0.2) rotate(140deg)`, opacity: 0 },
          ],
          { duration: 750, easing: "ease-out" },
        );
      }

      // Publish head, horn and hooves for the bubble, the companion streams and the routes.
      story.bubbles.x = sim.x + face * 20 * scale;
      story.bubbles.y = sim.y - 300 * scale;
      story.bubbles.horn.x = sim.x + face * 61 * scale;
      story.bubbles.horn.y = sim.y - 363 * scale;
      story.bubbles.feet.x = sim.x;
      story.bubbles.feet.dy = HOOF_BELOW_PELVIS * scale;
      story.bubbles.feet.y = sim.y + story.bubbles.feet.dy;
      story.bubbles.visible = true;
    });

    return () => {
      stop();
      window.clearTimeout(ctaTimer);
      root?.removeEventListener("pointerover", onOver);
      root?.removeEventListener("focusin", onOver);
      root?.removeEventListener("pointerout", onOut);
      root?.removeEventListener("focusout", onOut);
      window.removeEventListener("bubbles:pop", onPop);
      window.removeEventListener("bubbles:boop", onBoop);
      window.removeEventListener("bubbles:spark", onSpark);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, []);

  return (
    <>
      <div ref={trail} className="cw-glitter" aria-hidden="true">
        {Array.from({ length: GLITTER }, (_, k) => (
          <span key={k} />
        ))}
      </div>
      <div ref={wrap} className="cw-bubbles" data-show="0">
        <button
          type="button"
          className="cw-bubbles-hit"
          aria-label="Say hi to Bubbles"
          onClick={() => {
            if (performance.now() - boopAt.current < 900) return;
            boopAt.current = performance.now();
            story.boops += 1;
            window.dispatchEvent(new CustomEvent("bubbles:boop", { detail: story.boops }));
          }}
          onPointerEnter={() => {
            hovered.current = true;
          }}
          onPointerLeave={() => {
            hovered.current = false;
          }}
          onPointerMove={(event) => {
            const now = performance.now();
            const s = stroke.current;
            if (now - s.since > 1000) {
              s.since = now;
              s.travelled = 0;
            } else s.travelled += Math.abs(event.clientX - s.x);
            s.x = event.clientX;
            if (s.travelled < PET_PX || now - s.petAt < 2400) return;
            s.petAt = now;
            s.travelled = 0;
            window.dispatchEvent(new CustomEvent("bubbles:spark", { detail: "heart" }));
            say("Mmm. Right behind the ears.", 2000);
          }}
        />
        <div ref={figure} className="cw-bubbles-figure">
          <BubblesFigure uid="host" />
          <div ref={sparks} className="cw-sparks" aria-hidden="true">
            {SPARKS.map((s, k) => (
              <span key={k} style={{ "--dx": `${s.dx}px`, "--dy": `${s.dy}px`, "--r": `${s.r}deg`, "--d": `${s.d}ms` } as Vars}>
                {s.heart ? (
                  <svg viewBox="-10 -5 20 17" width="12" height="11" focusable="false">
                    <path d="M0 0c-2-4-9-3-9 2 0 4 6 7 9 9 3-2 9-5 9-9 0-5-7-6-9-2Z" fill="#FF5FA8" />
                  </svg>
                ) : null}
              </span>
            ))}
          </div>
        </div>
        <div className="cw-zzz" aria-hidden="true">
          <span>z</span>
          <span>z</span>
          <span>z</span>
        </div>
      </div>
    </>
  );
}
