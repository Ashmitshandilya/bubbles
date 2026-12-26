"use client";

import { useScroll, type MotionValue } from "motion/react";
import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { onFrame, type FrameFn } from "../engine/stage";

const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ld-motion"] });
  return () => mo.disconnect();
};

/** True once the runtime has switched the page from the still layout to the pinned, scroll-driven one. */
export function useMotionMode(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.hasAttribute("data-ld-motion"),
    () => false,
  );
}

/** A chapter's scroll progress while it is pinned: 0 when its top reaches the top, 1 when its bottom reaches the bottom. */
export function useChapterProgress(ref: RefObject<HTMLElement | null>): MotionValue<number> {
  return useScroll({ target: ref, offset: ["start start", "end end"] }).scrollYProgress;
}

/** Run `fn` on every frame of the page's one loop while `on` is true. The latest `fn` is always used. */
export function useFrame(fn: FrameFn, on = true) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    if (!on) return;
    return onFrame((dt, now) => latest.current(dt, now));
  }, [on]);
}
