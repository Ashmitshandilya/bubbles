// Appearance: Day / Night / Match my device (the same words as the sun and moon switch; stored as "light" / "dark"). Stored like the other display preferences (a flag in localStorage,
// never sent to the server), and resolved onto <html data-appearance="dark|light"> by a tiny script in <head> before the first
// paint, so no screen ever flashes the other look. One choice covers every page.

import { sweepSky } from "./sky-sweep";
import { PAUSE_STORAGE_KEY as PAUSE_KEY } from "./pause";

export const APPEARANCE_KEY = "bubbles.appearance";

export type Appearance = "dark" | "light" | "auto";
export type Resolved = "dark" | "light";

export const APPEARANCES: readonly { value: Appearance; label: string }[] = [
  { value: "light", label: "Day" },
  { value: "dark", label: "Night" },
  { value: "auto", label: "Match my device" },
];

type Read = Pick<Storage, "getItem">;
type Write = Pick<Storage, "setItem">;

/** Anything but a known value reads as "auto"; storage can throw in private windows. */
export function readAppearance(store: Read | null | undefined): Appearance {
  try {
    const v = store?.getItem(APPEARANCE_KEY);
    return v === "dark" || v === "light" ? v : "auto";
  } catch {
    return "auto";
  }
}

/** false = not remembered (the choice still applies until the page closes). */
export function writeAppearance(store: Write | null | undefined, value: Appearance): boolean {
  try {
    if (!store) return false;
    store.setItem(APPEARANCE_KEY, value);
    return true;
  } catch {
    return false;
  }
}

/** The theme to draw. Dark is the default where the device says nothing. */
export function resolveAppearance(choice: Appearance, deviceIsLight: boolean): Resolved {
  if (choice === "auto") return deviceIsLight ? "light" : "dark";
  return choice;
}

/** The browser bar (iPhone Safari's top and bottom) for each look: the same values as --bubbles-blush. */
const THEME_COLOR: Record<Resolved, string> = { light: "#FFF5F9", dark: "#050A12" };
const DEVICE_LIGHT = "(prefers-color-scheme: light)";

/**
 * Inline script for <head>: draws the chosen look before the first paint (and puts back Pause motion, Settings > This device), on the page and on the browser bar, and draws it again when
 * the device changes, another tab picks a look, or the browser brings an old page back. It owns the one theme-color tag, so the bar can
 * never follow the device while the page follows the choice. It must never throw.
 */
export const APPEARANCE_SCRIPT = `(function(){var d=function(){var c=null,l=false;try{c=localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)})}catch(e){}try{l=window.matchMedia("${DEVICE_LIGHT}").matches}catch(e){}var k=c==="dark"||c==="light"?c:(l?"light":"dark");try{document.documentElement.setAttribute("data-appearance",k);var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement("meta");m.setAttribute("name","theme-color");document.head.appendChild(m)}m.setAttribute("content",${JSON.stringify(THEME_COLOR)}[k])}catch(e){}};d();try{if(localStorage.getItem(${JSON.stringify(PAUSE_KEY)})==="1")document.documentElement.setAttribute("data-paused","")}catch(e){}try{window.addEventListener("pageshow",d);window.addEventListener("storage",d);window.matchMedia("${DEVICE_LIGHT}").addEventListener("change",d)}catch(e){}})();`;

/** Sent on window when the look is picked, so every control showing it can re-read. */
export const APPEARANCE_EVENT = "bubbles:appearance";

/** The one way to change the look from a button: remember it, draw it at once, tell the other controls. */
export function pickAppearance(choice: Appearance, deviceIsLight: boolean, store: Write | null): void {
  writeAppearance(store, choice);
  const look = resolveAppearance(choice, deviceIsLight);
  sweepSky(look, () => {
    document.documentElement.setAttribute("data-appearance", look);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[look]);
    window.dispatchEvent(new Event(APPEARANCE_EVENT));
  });
}
