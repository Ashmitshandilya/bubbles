// The day and night switch as one moment: a sunrise when day comes up, a moonrise when night falls. A view transition reveals the new
// look in a circle growing from the horizon while a sun or a moon climbs through it (app/sky-sweep.css). Where the browser has no view
// transitions, or motion is reduced or paused, the look simply changes.
import type { Resolved } from "./appearance";

type Sweeping = Document & { startViewTransition?: (update: () => Promise<void>) => { finished: Promise<unknown> } };

/** The new look's own content (a different landing story) is drawn by React just after the switch; wait for it before revealing. */
const SETTLE_MS = 60;

export function sweepSky(look: Resolved, draw: () => void, doc: Sweeping = document, still = calm()): void {
  const root = doc.documentElement;
  if (!doc.startViewTransition || still || root.getAttribute("data-appearance") === look) {
    draw();
    return;
  }
  const orb = doc.createElement("div");
  orb.className = `sky-orb sky-orb--${look}`;
  orb.setAttribute("aria-hidden", "true");
  root.setAttribute("data-sweep", look);
  const transition = doc.startViewTransition(async () => {
    draw();
    doc.body.append(orb);
    await new Promise((done) => setTimeout(done, SETTLE_MS));
  });
  // a skipped transition (a hidden tab, a second tap) still ran `draw`; only the decoration needs clearing
  const clear = () => {
    orb.remove();
    if (root.getAttribute("data-sweep") === look) root.removeAttribute("data-sweep");
  };
  transition.finished.then(clear, clear);
}

function calm(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.querySelector("[data-paused]") !== null;
}
