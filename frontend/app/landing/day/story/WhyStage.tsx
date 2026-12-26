"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Keeps the "Why today?" card whole on a short screen: first it is drawn a little smaller (never below MIN_SCALE),
 * and whatever still does not fit is carried up by the scroll (day.css reads --fit and --over).
 */
const MIN_SCALE = 0.84;

export function WhyStage({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // Layout sizes (offset*) ignore the transform, so fitting never feeds back into itself.
    const measure = () => {
      const room = window.innerHeight - el.offsetTop - 12;
      const height = el.offsetHeight;
      if (room <= 0 || height <= 0) return;
      const fit = Math.max(MIN_SCALE, Math.min(1, room / height));
      el.style.setProperty("--fit", fit.toFixed(3));
      const over = Math.max(0, Math.round(height * fit - room));
      el.style.setProperty("--over", `${over}px`);
      // The heading only makes way when the card really has to travel up.
      el.closest<HTMLElement>(".cw-ch")?.style.setProperty("--fade", over > 0 ? "1.8" : "0");
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <div ref={wrap} className="cw-why-card">
      {children}
    </div>
  );
}
