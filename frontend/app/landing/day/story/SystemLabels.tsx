"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { CHAPTER_INDEX, focusOn, isLead, onStoryFrame, range, story } from "./store";

/**
 * The body systems, around Bubbles. Scrolling lights them one by one: a dotted thread reaches out from her, the
 * label pops, she says a line and acts it out (story/BubblesHost.tsx). On the calm page they are a simple list.
 */
const SYSTEMS = [
  { key: "brain", name: "Brain and mood", signals: "Mood, stress, focus", line: "Stress and mood count too.", x: 50, y: 8 },
  { key: "hormones", name: "Hormones", signals: "Cycle, energy", line: "Your cycle changes the weather in here.", x: 84, y: 28 },
  { key: "heart", name: "Heart and circulation", signals: "Heart rate, blood pressure", line: "Thump, thump. I'm listening.", x: 84, y: 72 },
  { key: "sleep", name: "Sleep and recovery", signals: "Sleep, activity", line: "Yawn... short nights show up everywhere.", x: 50, y: 92 },
  { key: "gut", name: "Gut and digestion", signals: "Food, water, symptoms", line: "Snacks and water leave clues.", x: 16, y: 72 },
  { key: "cycle", name: "Reproductive health", signals: "Periods, symptoms", line: "Your rhythm, not an average one.", x: 16, y: 28 },
];

type Vars = CSSProperties & Record<`--${string}`, string | number>;

export function SystemLabels() {
  const hub = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const index = CHAPTER_INDEX.body;
    let shown = -2;
    return onStoryFrame(() => {
      const state = story.chapters[index];
      const k = isLead(index) && state.p >= 0.08 ? Math.min(SYSTEMS.length - 1, Math.floor(range(state.p, 0.08, 0.86) * SYSTEMS.length)) : -1;
      story.system = k;
      const items = hub.current?.querySelectorAll<HTMLElement>("li");
      if (k >= 0 && items) story.focus = focusOn(items[k]);
      if (k === shown) return;
      shown = k;
      items?.forEach((li, i) => {
        li.toggleAttribute("data-lit", i <= k);
        li.toggleAttribute("data-now", i === k);
      });
      hub.current?.querySelectorAll("path").forEach((path, i) => path.toggleAttribute("data-lit", i <= k));
      const says = line.current;
      if (!says) return;
      if (k >= 0) says.textContent = SYSTEMS[k].line;
      says.toggleAttribute("data-show", k >= 0);
    });
  }, []);

  return (
    <div ref={hub} className="cw-hub">
      <svg className="cw-hub-threads" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {SYSTEMS.map((s) => (
          <path key={s.key} d={`M50 50 Q ${(50 + s.x) / 2 + (s.y - 50) * 0.18} ${(50 + s.y) / 2 - (s.x - 50) * 0.18} ${s.x} ${s.y}`} />
        ))}
      </svg>
      <span className="cw-hub-seat" data-stand="systems" aria-hidden="true" />
      <p ref={line} className="cw-hub-line" aria-hidden="true" />
      <ul className="cw-systems" aria-label="Body systems Bubbles pays attention to">
        {SYSTEMS.map((s) => (
          <li key={s.key} className="cw-sys" style={{ "--x": `${s.x}%`, "--y": `${s.y}%` } as Vars}>
            <strong>{s.name}</strong>
            <span className="cw-mono">{s.signals}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
