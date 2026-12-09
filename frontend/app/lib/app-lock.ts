// App lock: the rules that do not need a browser. The setting lives only on this device (localStorage), because a lock is about the
// phone or laptop in your hand; the server keeps the public key of each device lock (backend/app_lock.py).
// components/AppLock.tsx wires these rules to the page.

export const LOCK_KEY = "bubbles.app-lock";
export const SEEN_KEY = "bubbles.app-lock.seen";

/** How long the app may be out of sight before it locks. */
export const LOCK_MINUTES = [1, 5, 15] as const;
export type LockMinutes = (typeof LOCK_MINUTES)[number];

export interface LockSetting {
  on: boolean;
  minutes: LockMinutes;
  /** The id of this device's lock on the server. A lock without one is not a lock. */
  credId: string | null;
}

export const LOCK_OFF: LockSetting = { on: false, minutes: 5, credId: null };

/** When the app was last in view, and which sign-in it belonged to (so a fresh password sign-in never lands on a lock). */
export interface Seen {
  at: number;
  epoch: string | null;
}

type Read = Pick<Storage, "getItem">;
type Write = Pick<Storage, "setItem">;

function minutesOf(value: unknown): LockMinutes {
  return LOCK_MINUTES.find((m) => m === value) ?? LOCK_OFF.minutes;
}

/** Anything unreadable, partial or switched off reads as "no lock". Storage can throw (private windows, blocked site data). */
export function readLockSetting(store: Read | null | undefined): LockSetting {
  try {
    const raw = store?.getItem(LOCK_KEY);
    if (!raw) return LOCK_OFF;
    const data: unknown = JSON.parse(raw);
    if (data === null || typeof data !== "object") return LOCK_OFF;
    const { on, minutes, credId } = data as Record<string, unknown>;
    const id = typeof credId === "string" && credId.length > 0 && credId.length <= 1400 ? credId : null;
    return { on: on === true && id !== null, minutes: minutesOf(minutes), credId: id };
  } catch {
    return LOCK_OFF;
  }
}

/** false = not remembered (the lock then lasts only until the page closes, so the app says so). */
export function writeLockSetting(store: Write | null | undefined, setting: LockSetting): boolean {
  try {
    if (!store) return false;
    store.setItem(LOCK_KEY, JSON.stringify({ on: setting.on, minutes: setting.minutes, credId: setting.credId }));
    return true;
  } catch {
    return false;
  }
}

export function readSeen(store: Read | null | undefined): Seen | null {
  try {
    const raw = store?.getItem(SEEN_KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (data === null || typeof data !== "object") return null;
    const { at, epoch } = data as Record<string, unknown>;
    return typeof at === "number" && Number.isFinite(at) ? { at, epoch: typeof epoch === "string" ? epoch : null } : null;
  } catch {
    return null;
  }
}

export function writeSeen(store: Write | null | undefined, seen: Seen): void {
  try {
    store?.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    /* the next open simply locks, which is the safe direction */
  }
}

/**
 * Should the app be locked right now? Checked when the page opens and whenever it comes back into view.
 *  - no lock set up: never;
 *  - never seen before, or the clock went backwards: locked (the safe direction);
 *  - a different sign-in than the one last seen: not locked, because the person has just proved who they are with their password;
 *  - otherwise: out of sight for at least the chosen time.
 */
export function shouldLock(setting: LockSetting, seen: Seen | null, now: number, epoch: string | null): boolean {
  if (!setting.on || !setting.credId) return false;
  if (!seen) return true;
  if (seen.epoch !== null && epoch !== null && seen.epoch !== epoch) return false;
  if (seen.at > now + 60_000) return true;
  return now - seen.at >= setting.minutes * 60_000;
}

/** True when this browser can make and use a WebAuthn credential at all. */
export function hasWebAuthn(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential === "function" && !!navigator.credentials;
}

/** Whether a fingerprint, face or PIN is set up on this device (null when the browser cannot say). */
export async function hasDeviceCheck(): Promise<boolean | null> {
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return null;
  }
}

/** What this browser can do for a lock. "app" is the Android app, which gets its own fingerprint lock in a later phase. */
export type LockSupport = "ready" | "app" | "no-browser" | "no-device-check";

export function lockSupport(input: { native: boolean; hasWebAuthn: boolean; platformCheck: boolean | null }): LockSupport {
  if (input.native) return "app";
  if (!input.hasWebAuthn) return "no-browser";
  return input.platformCheck === false ? "no-device-check" : "ready";
}

export const SUPPORT_WORDS: Record<Exclude<LockSupport, "ready">, string> = {
  app: "The app lock for the Android app is coming. For now, use your phone's own screen lock.",
  "no-browser": "This browser cannot lock Bubbles. Try a recent Chrome, Safari, Edge or Firefox.",
  "no-device-check": "This device has no fingerprint, face or screen PIN set up. Add one in the device's settings, then come back.",
};

/** What a failed unlock means for the screen. 429 = paused (sign in again), 404 = the lock is gone, anything else = try again. */
export type UnlockFailure = "paused" | "gone" | "retry";

export function unlockFailure(status: number | null): UnlockFailure {
  return status === 429 ? "paused" : status === 404 ? "gone" : "retry";
}

/** The word for a lock's last use, never a guess: "Never used" when there is no date. */
export function lastUsedWords(iso: string | null | undefined, now: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "Not used yet";
  const minutes = Math.max(0, Math.round((now - t) / 60_000));
  if (minutes < 2) return "Used just now";
  if (minutes < 60) return `Used ${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Used ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `Used ${days} ${days === 1 ? "day" : "days"} ago`;
}

export function minutesLabel(minutes: LockMinutes): string {
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

/** A short, plain name for this device ("Chrome on Android"), shown in the list of locks. It is read from the browser's own words and never leaves the account. */
export function deviceLabel(userAgent: string): string {
  const os = /iPhone/.test(userAgent) ? "iPhone" : /iPad/.test(userAgent) ? "iPad" : /Android/.test(userAgent) ? "Android" : /Windows/.test(userAgent) ? "Windows" : /CrOS/.test(userAgent) ? "Chromebook" : /Mac OS X|Macintosh/.test(userAgent) ? "Mac" : /Linux/.test(userAgent) ? "Linux" : "";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Firefox\/|FxiOS\//.test(userAgent) ? "Firefox" : /Chrome\/|CriOS\//.test(userAgent) ? "Chrome" : /Safari\//.test(userAgent) ? "Safari" : "";
  return [browser, os].filter(Boolean).join(" on ") || "This device";
}
