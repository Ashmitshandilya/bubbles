"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { PHASE_COLORS } from "../atmosphere/palette";
import { CHAPTER_INDEX, onStoryFrame, range, story } from "./store";

/**
 * The example cycle as a ring of 28 loose pearls, one a day. It turns with the scroll so today's pearl is always at
 * the top, where Bubbles sits. One element rotates; nothing is redrawn.
 */
const DAYS = Array.from({ length: 28 }, (_, k) => {
  const day = k + 1;
  const color = day <= 5 ? PHASE_COLORS.period : day <= 13 ? PHASE_COLORS.follicular : day <= 16 ? PHASE_COLORS.ovulation : PHASE_COLORS.luteal;
  return { day, color };
});

type Vars = CSSProperties & Record<`--${string}`, string | number>;

export function CycleOrbit() {
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let turned = "";
    let today = -1;
    return onStoryFrame(() => {
      const el = ring.current;
      if (!el) return;
      const df = range(story.chapters[CHAPTER_INDEX.cycle].p, 0.04, 0.62) * 27.999;
      const turn = `${((-df * 360) / 28).toFixed(2)}deg`;
      if (turn !== turned) {
        turned = turn;
        el.style.rotate = turn;
      }
      const d = Math.floor(df);
      if (d !== today) {
        el.children[today]?.removeAttribute("data-now");
        el.children[d]?.setAttribute("data-now", "");
        today = d;
      }
    });
  }, []);

  return (
    <div className="cw-orbit" data-stand="orbit" aria-hidden="true">
      <div ref={ring} className="cw-orbit-ring">
        {DAYS.map((d, k) => (
          <span key={d.day} style={{ "--a": `${(k * 360) / 28}deg`, "--c": d.color } as Vars} />
        ))}
      </div>
    </div>
  );
}
