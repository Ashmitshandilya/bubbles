"use client";

// Day and night are two different landing stories, chosen by the one day and night switch. The server cannot know the look, so it
// sends both and CSS shows the right one from the first paint; once the page is running only the one on screen stays, so the other
// costs nothing. The two stories tell the same beats in the same order (sections marked data-beat), so picking the other look
// halfway down lands on the same beat of the other story.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import "./look.css";

function subscribe(change: () => void) {
  const watch = new MutationObserver(change);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
  return () => watch.disconnect();
}

const look = (): "day" | "night" => (document.documentElement.getAttribute("data-appearance") === "light" ? "day" : "night");

export function LookSwitch({ day, night }: { day: ReactNode; night: ReactNode }) {
  const now = useSyncExternalStore(subscribe, look, () => null);
  const before = useRef(now);
  const beat = useRef<string | null>(null);

  // which beat is under the middle of the screen, kept up to date so it is known the moment the look changes
  useEffect(() => {
    if (!now) return;
    const changed = before.current !== null && before.current !== now;
    before.current = now;
    let watch: IntersectionObserver | null = null;
    // a frame later the new story has its real heights (its chapters pin after their runtime starts)
    const frame = requestAnimationFrame(() => {
      const beats = Array.from(document.querySelectorAll<HTMLElement>(`.lk-${now} [data-beat]`));
      if (changed) {
        const to = beats.find((el) => el.dataset.beat === beat.current);
        // the day chapters are pinned and fade their words in, so arrive a third of the way through one, not at its first pixel
        const into = to?.closest('[data-story="on"]') ? to.offsetHeight * 0.35 : 0;
        window.scrollTo(0, to && beat.current !== "hero" ? to.getBoundingClientRect().top + window.scrollY + into : 0);
      }
      watch = new IntersectionObserver(
        (seen) => {
          for (const e of seen) if (e.isIntersecting) beat.current = (e.target as HTMLElement).dataset.beat ?? null;
        },
        { rootMargin: "-50% 0px -50% 0px" },
      );
      beats.forEach((el) => watch?.observe(el));
    });
    return () => {
      cancelAnimationFrame(frame);
      watch?.disconnect();
    };
  }, [now]);

  return (
    <>
      {now !== "night" && <div className="lk-day">{day}</div>}
      {now !== "day" && <div className="lk-night">{night}</div>}
    </>
  );
}
