"use client";

import { useEffect } from "react";
import { ENTER_VARIANTS, timeOfDay } from "../atmosphere/palette";
import { layerBackground, phaseMixAtDay } from "../atmosphere/sky";
import { restorePaused } from "./motion";
import { CHAPTERS, CHAPTER_INDEX, clamp01, measureRects, range, resetStory, rotateFocus, smooth, story } from "./store";

/**
 * Drives the whole day story from one requestAnimationFrame loop (no scroll listeners, no React state). Each frame it
 * eases the scroll position, works out every chapter's progress and hand-over, and writes them as CSS custom properties
 * (`--p`, `--in`, `--out`) on the chapter sections. Chapter layers are fixed to the viewport, so scrolling scrubs the
 * story instead of moving the page. The skies are painted once and only cross-faded by opacity.
 *
 * Reduced motion: the director stands down and the page renders as a calm, normally scrolling document (day.css).
 */

const HANDOVER = 0.6; // fraction of a viewport used to cross-fade between chapters
/** The example cycle day (0..27.999) runs over this part of the cycle chapter's progress (shared with CycleDay). */
const CYCLE_DAYS = { from: 0.04, to: 0.62, span: 27.999 } as const;

const fmt = (v: number) => (Math.round(v * 10000) / 10000).toString();

export function ScrollDirector() {
  useEffect(() => {
    resetStory();
    const root = document.querySelector<HTMLElement>(".cw");
    if (!root) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    story.reduced = motion.matches;
    story.active = !story.reduced;
    root.dataset.story = story.active ? "on" : "static";
    // Reduced motion: no loop, the calm page (day.css).
    if (!story.active) return;
    // The visitor's remembered "Pause motion" choice.
    restorePaused(root);

    const sections = Array.from(root.querySelectorAll<HTMLElement>("section[data-chapter]"));
    const n = sections.length;
    const footer = root.querySelector<HTMLElement>(".cw-footer");
    const final = root.querySelector<HTMLElement>(".cw-final");
    let footerTop = Infinity;
    let tops: number[] = [];
    let heights: number[] = [];
    const measure = () => {
      story.vw = window.innerWidth;
      story.vh = window.innerHeight;
      story.mobile = story.vw < 820;
      const sy = window.scrollY;
      tops = sections.map((s) => s.getBoundingClientRect().top + sy);
      heights = sections.map((s) => s.offsetHeight);
      if (footer) footerTop = footer.getBoundingClientRect().top + sy;
    };
    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(root);
    window.addEventListener("resize", measure);

    const onPointer = (event: PointerEvent) => {
      story.pointer.x = (event.clientX / story.vw) * 2 - 1;
      story.pointer.y = -(event.clientY / story.vh) * 2 + 1;
      story.pointer.has = event.pointerType === "mouse" || event.pointerType === "pen";
    };
    const onLeave = () => {
      story.pointer.has = false;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    const written = sections.map(() => ({ p: "", in: "", out: "", on: false }));
    // A custom property changed on .cw restyles the whole page; changed on the one small element that reads it,
    // it costs almost nothing. So each variable is written to its consumer, not the root.
    const rail = root.querySelector<HTMLElement>(".cw-rail") ?? root;
    const dive = root.querySelectorAll<HTMLElement>(".cw-portal--rim, .cw-portal--dive");
    const bloom = root.querySelector<HTMLElement>(".cw-portal--bloom") ?? root;
    const written_vars = new Map<string, string>();
    const setOn = (els: HTMLElement | Iterable<HTMLElement>, name: string, value: string) => {
      if (written_vars.get(name) === value) return;
      written_vars.set(name, value);
      for (const el of els instanceof HTMLElement ? [els] : els) el.style.setProperty(name, value);
    };

    /* The skies: one layer per chapter, painted once. "Her sky follows your clock": the first takes the visitor's time of day. */
    const skies = Array.from(root.querySelectorAll<HTMLElement>(".cw-skyl"));
    const phases = Array.from(root.querySelectorAll<HTMLElement>(".cw-skyp"));
    const tod = ENTER_VARIANTS[timeOfDay(new Date().getHours())];
    const oklab = CSS.supports("background", "linear-gradient(in oklab, red, blue)");
    if (skies[0]) skies[0].style.background = layerBackground(tod, oklab);
    sections[0].dataset.tone = tod.tone;
    const shown = skies.map(() => "");
    const paint = (el: HTMLElement, i: number, list: string[], o: number) => {
      const v = o <= 0.001 ? "0" : fmt(Math.min(1, o));
      if (list[i] === v) return;
      list[i] = v;
      el.style.opacity = v;
      el.style.visibility = v === "0" ? "hidden" : "visible";
    };
    const phaseShown = phases.map(() => "");

    const companion = CHAPTER_INDEX.companion;
    const cycle = CHAPTER_INDEX.cycle;
    let y = window.scrollY;
    let last = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      measureRects(); // layout reads first, while the last paint left it clean (store.ts rectOf)
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const raw = window.scrollY;
      y += (raw - y) * (1 - Math.exp(-dt * 9));
      if (Math.abs(raw - y) < 0.05) y = raw;
      story.y = y;

      const x = story.vh * HANDOVER;
      let current = 0;
      for (let i = 0; i < n; i += 1) {
        const top = tops[i];
        const h = heights[i];
        const state = story.chapters[i];
        // A chapter's own story starts half-way through its hand-over, as it appears, so it never arrives as an empty screen.
        const lead = i === 0 ? 0 : x / 2;
        state.p = clamp01((y - top + lead) / Math.max(1, h - x + lead));
        state.enter = i === 0 ? 1 : clamp01((y - (top - x)) / x);
        state.exit = i === n - 1 ? 0 : clamp01((y - (top + h - x)) / x);
        if (y >= top - 0.5) current = i;

        const w = written[i];
        const section = sections[i];
        const p = fmt(state.p);
        const enter = fmt(state.enter);
        const exit = fmt(state.exit);
        if (w.p !== p) section.style.setProperty("--p", (w.p = p));
        if (w.in !== enter) section.style.setProperty("--in", (w.in = enter));
        if (w.out !== exit) section.style.setProperty("--out", (w.out = exit));
        const on = state.enter > 0 && state.exit < 1;
        if (w.on !== on) {
          w.on = on;
          section.toggleAttribute("data-on", on);
        }
      }
      story.current = current;
      story.blend = story.chapters[current].exit;
      const next = Math.min(current + 1, n - 1);

      // The sky: this chapter's layer, with the next one fading in over it through the hand-over.
      const t = smooth(story.blend);
      for (let i = 0; i < skies.length; i += 1) paint(skies[i], i, shown, i === current ? 1 : i === next ? t : 0);
      // The cycle sky takes the colour of the example day's phase: four painted layers, two of them mixed.
      if (current === cycle || next === cycle) {
        const mix = phaseMixAtDay(range(story.chapters[cycle].p, CYCLE_DAYS.from, CYCLE_DAYS.to) * CYCLE_DAYS.span);
        for (let i = 0; i < phases.length; i += 1) paint(phases[i], i, phaseShown, i === Math.floor(mix) ? 1 : i === Math.floor(mix) + 1 ? mix % 1 : 0);
      }
      const lead = story.blend < 0.5 ? current : next;
      // Portal 1 opens into the body (the dive), portal 2 blooms out of her horn into the care chapter.
      const portalDive = current === CHAPTER_INDEX.why ? story.blend : 0;
      const portalBloom = current === companion ? story.blend : 0;
      // The nav reads against whatever fills the screen, portals included.
      const own = lead === 0 ? tod.tone : CHAPTERS[lead].tone;
      const tone = portalDive > 0.55 ? "dark" : portalBloom > 0.55 ? "light" : own;
      if (root.dataset.tone !== tone) root.dataset.tone = tone;
      if (root.dataset.active !== CHAPTERS[lead].key) root.dataset.active = CHAPTERS[lead].key;
      // Where the story is, fractionally (4.5 = halfway from chapter 4 to 5): the rail's ticks grow and fade from it.
      setOn(rail, "--ch", fmt(current + story.blend));

      // (Each is only drawn during its own hand-over; afterwards the sky layer already matches.)
      setOn(dive, "--dive", fmt(portalDive * portalDive));
      // ...and it opens from her body centre, not a fixed spot on the screen.
      if (portalDive > 0 && story.bubbles.visible) {
        setOn(dive, "--dive-x", `${Math.round(story.bubbles.feet.x)}px`);
        setOn(dive, "--dive-y", `${Math.round((story.bubbles.y + story.bubbles.feet.y) / 2)}px`);
      }
      setOn(bloom, "--bloom", fmt(portalBloom * portalBloom));
      if (current === companion && story.bubbles.visible) {
        setOn(bloom, "--bloom-x", `${Math.round(story.bubbles.horn.x)}px`);
        setOn(bloom, "--bloom-y", `${Math.round(story.bubbles.horn.y)}px`);
      }
      // The footer rides up over the last screen: the finale makes room for it.
      if (final) setOn(final, "--lift", `${Math.max(0, Math.round(raw + story.vh - footerTop))}px`);
      rotateFocus();
      for (const listener of story.listeners) listener(dt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      story.active = false;
      resetStory();
    };
  }, []);

  return null;
}
