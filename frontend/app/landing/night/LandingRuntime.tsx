"use client";

// The landing's runtime: decides how much of the experience this visit gets (plan 3.2 tiers), starts the one animation loop, mounts the
// fixed 3D canvas and keeps `stage` in step with the page (which chapter is active, the theme, Pause motion, the pointer).
//
// The page is complete without any of this: the server renders every chapter as a still page, and `html[data-ld-motion]` (set here, and
// before first paint by a tiny script) turns on the pinned, scroll-driven layout. Reduced motion, Save-Data and a browser without WebGL2
// stay on the still page. If the 3D scene cannot start, the still page comes back.
import { useEffect, useRef, useState } from "react";
import { FrameMonitor, canPromote, pickInitialTier, readStoredTier, writeStoredTier, type Tier } from "./perf/tier";
import { onFrame, onFrameTime, stage, startLoop } from "./engine/stage";
import { parsePose } from "./scroll";

type Conn = { saveData?: boolean };
type Nav = Navigator & { deviceMemory?: number; connection?: Conn };

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function hasWebGL2(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function LandingRuntime() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const nav = navigator as Nav;
    const narrow = () => window.innerWidth < 760;
    const mobile = window.matchMedia("(pointer: coarse)").matches || narrow();
    const env = {
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      webgl2: hasWebGL2(),
      saveData: Boolean(nav.connection?.saveData),
      mobile,
      deviceMemory: nav.deviceMemory ?? null,
      hardwareConcurrency: navigator.hardwareConcurrency ?? null,
      storedTier: readStoredTier(sessionStore()),
    };
    if (pickInitialTier(env) === "static") {
      root.removeAttribute("data-ld-motion");
      return;
    }
    root.setAttribute("data-ld-motion", "");
    let tier: Exclude<Tier, "static"> = !mobile && canPromote(env) && env.storedTier !== "lite" ? "full" : "lite";
    const cleanup: (() => void)[] = [];
    let dead = false;

    stage.narrow = narrow();
    stage.pointer.fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const readLook = () => (stage.paused = root.hasAttribute("data-paused"));
    readLook();
    const look = new MutationObserver(readLook);
    look.observe(root, { attributes: true, attributeFilter: ["data-paused"] });
    cleanup.push(() => look.disconnect());

    // which chapter is under the middle of the screen, and the pose of the body it asks for
    const poseEls = Array.from(document.querySelectorAll<HTMLElement>("[data-pose]"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          stage.active = (el.dataset.ch ?? "hero") as typeof stage.active;
          stage.pose = parsePose(el.dataset.pose, el.dataset.poseM, narrow());
          stage.scan = -9;
          stage.focus = null;
        }
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    poseEls.forEach((el) => io.observe(el));
    cleanup.push(() => io.disconnect());

    let lastInput = performance.now();
    const touch = () => (lastInput = performance.now());
    const move = (e: PointerEvent) => {
      stage.pointer.x = e.clientX;
      stage.pointer.y = e.clientY;
      touch();
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", touch, { passive: true });
    window.addEventListener("keydown", touch);
    window.addEventListener("touchstart", touch, { passive: true });
    cleanup.push(() => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", touch);
      window.removeEventListener("keydown", touch);
      window.removeEventListener("touchstart", touch);
    });

    cleanup.push(startLoop());

    let scene: import("./engine/scene").LandingScene | null = null;
    void (async () => {
      const el = canvas.current;
      if (!el) return;
      try {
        const { LandingScene } = await import("./engine/scene");
        if (dead) return;
        scene = new LandingScene(el, tier, narrow());
        root.setAttribute("data-ld-tier", tier);
        // a lost graphics context (a driver reset, too many contexts): the finished still page takes over, nothing is left half drawn
        const lost = (e: Event) => {
          e.preventDefault();
          root.removeAttribute("data-ld-motion");
          root.removeAttribute("data-ld-ready");
          root.setAttribute("data-ld-tier", "static");
        };
        el.addEventListener("webglcontextlost", lost);
        cleanup.push(() => el.removeEventListener("webglcontextlost", lost));
        const onResize = () => scene?.resize();
        window.addEventListener("resize", onResize);
        cleanup.push(() => window.removeEventListener("resize", onResize));

        const monitor = new FrameMonitor();
        cleanup.push(
          onFrameTime((ms) => {
            monitor.push(ms);
            if (tier === "full" && monitor.shouldDemote()) {
              // slow frames: a lower pixel ratio, remembered for this visit; no layout change mid-scroll
              tier = "lite";
              scene?.setTier("lite");
              root.setAttribute("data-ld-tier", "lite");
              writeStoredTier(sessionStore(), "lite");
              monitor.reset();
            }
          }),
        );
        cleanup.push(onFrame((dt, now) => scene?.frame(dt, now - lastInput)));
        await scene.loadBody((p) => !dead && setLoading(p));
        if (dead) return;
        setLoading(null);
        root.setAttribute("data-ld-ready", "");
      } catch {
        // WebGL could not start or the model could not load: the page is complete without it
        if (!dead) {
          setLoading(null);
          if (!scene) root.removeAttribute("data-ld-motion");
        }
      }
    })();

    return () => {
      dead = true;
      for (const c of cleanup.reverse()) c();
      scene?.dispose();
      scene = null;
      root.removeAttribute("data-ld-ready");
      root.removeAttribute("data-ld-motion");
      root.removeAttribute("data-ld-tier");
    };
  }, []);

  return (
    <>
      <canvas ref={canvas} className="ld-canvas" aria-hidden="true" />
      {loading !== null && (
        <p className="ld-loading" role="status">
          Loading the body model {Math.round(loading * 100)}%
        </p>
      )}
    </>
  );
}
