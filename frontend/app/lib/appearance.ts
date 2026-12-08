// Appearance: Dark / Light / Match my device. Stored like the other display preferences (a flag in localStorage,
// never sent to the server), and resolved onto <html data-appearance="dark|light"> by a tiny script in <head> before the first
// paint, so the new look never flashes the wrong theme. Until Phase 4 it only affects screens already on the scan theme.

export const APPEARANCE_KEY = "bubbles.appearance";

export type Appearance = "dark" | "light" | "auto";
export type Resolved = "dark" | "light";

export const APPEARANCES: readonly { value: Appearance; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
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

/** Inline script for <head>: resolves the choice onto <html data-appearance> before paint. It must never throw. */
export const APPEARANCE_SCRIPT = `(function(){try{var c=null;try{c=localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)})}catch(e){}var l=false;try{l=window.matchMedia("(prefers-color-scheme: light)").matches}catch(e){}document.documentElement.setAttribute("data-appearance",c==="dark"||c==="light"?c:(l?"light":"dark"))}catch(e){}})();`;
