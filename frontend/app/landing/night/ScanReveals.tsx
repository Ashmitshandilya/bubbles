"use client";

// The night story's headline entrance: a beam of the scanner passes and the words are there behind it. Once per headline, only for
// those still below the screen when the page starts, and never with motion off, so no words are ever held back without a reason.
import { useEffect } from "react";

export function ScanReveals() {
  useEffect(() => {
    const root = document.documentElement;
    if (!root.hasAttribute("data-ld-motion") || root.hasAttribute("data-paused")) return;
    const heads = Array.from(document.querySelectorAll<HTMLElement>(".ld main h2")).filter((h) => h.getBoundingClientRect().top > window.innerHeight);
    const watch = new IntersectionObserver(
      (seen) => {
        for (const e of seen) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute("data-scan", "go");
          watch.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    for (const h of heads) {
      h.setAttribute("data-scan", "wait");
      watch.observe(h);
    }
    return () => {
      watch.disconnect();
      for (const h of heads) h.removeAttribute("data-scan");
    };
  }, []);
  return null;
}
