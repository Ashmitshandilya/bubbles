/**
 * Checks for the app lock rules. Run: npx vitest run app/lib/app-lock.test.ts
 * Default OFF, storage that throws must not break anything, a fresh sign-in must never meet a lock, and an unreadable past locks.
 */
import { describe, expect, it } from "vitest";
import {
  deviceLabel, LOCK_KEY, LOCK_OFF, SEEN_KEY, lastUsedWords, lockSupport, minutesLabel, readLockSetting, readSeen, shouldLock, unlockFailure, writeLockSetting, writeSeen,
  type LockSetting,
} from "./app-lock";

function store(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}
const throwing = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};
const ON: LockSetting = { on: true, minutes: 5, credId: "abc" };
const MIN = 60_000;
const NOW = 1_800_000_000_000;

describe("the lock setting", () => {
  it("is off by default and for anything unreadable", () => {
    expect(readLockSetting(store())).toEqual(LOCK_OFF);
    expect(readLockSetting(null)).toEqual(LOCK_OFF);
    expect(readLockSetting(store({ [LOCK_KEY]: "not json" }))).toEqual(LOCK_OFF);
    expect(readLockSetting(store({ [LOCK_KEY]: "null" }))).toEqual(LOCK_OFF);
    expect(readLockSetting(store({ [LOCK_KEY]: JSON.stringify({ on: "yes", minutes: 5, credId: "abc" }) })).on).toBe(false);
  });

  it("is never on without a credential id", () => {
    expect(readLockSetting(store({ [LOCK_KEY]: JSON.stringify({ on: true, minutes: 5 }) })).on).toBe(false);
    expect(readLockSetting(store({ [LOCK_KEY]: JSON.stringify({ on: true, minutes: 5, credId: "" }) })).on).toBe(false);
  });

  it("round-trips, and an odd time falls back to 5 minutes", () => {
    const s = store();
    expect(writeLockSetting(s, { on: true, minutes: 15, credId: "abc" })).toBe(true);
    expect(readLockSetting(s)).toEqual({ on: true, minutes: 15, credId: "abc" });
    expect(readLockSetting(store({ [LOCK_KEY]: JSON.stringify({ on: true, minutes: 7, credId: "abc" }) })).minutes).toBe(5);
  });

  it("survives storage that throws or is missing", () => {
    expect(readLockSetting(throwing)).toEqual(LOCK_OFF);
    expect(writeLockSetting(throwing, ON)).toBe(false);
    expect(writeLockSetting(null, ON)).toBe(false);
    expect(readSeen(throwing)).toBeNull();
    expect(() => writeSeen(throwing, { at: 1, epoch: null })).not.toThrow();
  });

  it("remembers when the app was last in view", () => {
    const s = store();
    writeSeen(s, { at: NOW, epoch: "t1" });
    expect(readSeen(s)).toEqual({ at: NOW, epoch: "t1" });
    expect(readSeen(store({ [SEEN_KEY]: JSON.stringify({ at: "soon" }) }))).toBeNull();
    expect(readSeen(store({ [SEEN_KEY]: "{" }))).toBeNull();
  });
});

describe("when the app locks", () => {
  it("never locks without a lock set up", () => {
    expect(shouldLock(LOCK_OFF, null, NOW, null)).toBe(false);
    expect(shouldLock({ on: true, minutes: 5, credId: null }, null, NOW, null)).toBe(false);
  });

  it("locks after the chosen time out of sight, and not before", () => {
    for (const minutes of [1, 5, 15] as const) {
      const setting = { on: true, minutes, credId: "abc" };
      expect(shouldLock(setting, { at: NOW - minutes * MIN + 1, epoch: null }, NOW, null)).toBe(false);
      expect(shouldLock(setting, { at: NOW - minutes * MIN, epoch: null }, NOW, null)).toBe(true);
    }
  });

  it("locks a cold start with no record, and a clock that went backwards", () => {
    expect(shouldLock(ON, null, NOW, null)).toBe(true);
    expect(shouldLock(ON, { at: NOW + 10 * MIN, epoch: null }, NOW, null)).toBe(true);
  });

  it("does not lock straight after a new password sign-in", () => {
    expect(shouldLock(ON, { at: NOW - 3 * 60 * MIN, epoch: "sign-in-1" }, NOW, "sign-in-2")).toBe(false);
    expect(shouldLock(ON, { at: NOW - 3 * 60 * MIN, epoch: "sign-in-1" }, NOW, "sign-in-1")).toBe(true);
    expect(shouldLock(ON, { at: NOW - 3 * 60 * MIN, epoch: null }, NOW, "sign-in-2")).toBe(true);   // no earlier sign-in to compare: time decides
  });
});

describe("support and failures", () => {
  it("says what the device can do", () => {
    expect(lockSupport({ native: true, hasWebAuthn: true, platformCheck: true })).toBe("app");
    expect(lockSupport({ native: false, hasWebAuthn: false, platformCheck: null })).toBe("no-browser");
    expect(lockSupport({ native: false, hasWebAuthn: true, platformCheck: false })).toBe("no-device-check");
    expect(lockSupport({ native: false, hasWebAuthn: true, platformCheck: true })).toBe("ready");
    expect(lockSupport({ native: false, hasWebAuthn: true, platformCheck: null })).toBe("ready");   // the browser could not say: let the person try
  });

  it("reads an unlock failure from the status", () => {
    expect(unlockFailure(429)).toBe("paused");
    expect(unlockFailure(404)).toBe("gone");
    expect(unlockFailure(400)).toBe("retry");
    expect(unlockFailure(null)).toBe("retry");
  });

  it("words last use plainly and never guesses", () => {
    expect(lastUsedWords(null, NOW)).toBe("Not used yet");
    expect(lastUsedWords("nonsense", NOW)).toBe("Not used yet");
    expect(lastUsedWords(new Date(NOW - 30_000).toISOString(), NOW)).toBe("Used just now");
    expect(lastUsedWords(new Date(NOW - 10 * MIN).toISOString(), NOW)).toBe("Used 10 minutes ago");
    expect(lastUsedWords(new Date(NOW - 60 * MIN).toISOString(), NOW)).toBe("Used 1 hour ago");
    expect(lastUsedWords(new Date(NOW - 49 * 60 * MIN).toISOString(), NOW)).toBe("Used 2 days ago");
    expect(minutesLabel(1)).toBe("1 minute");
    expect(minutesLabel(15)).toBe("15 minutes");
  });
});

describe("device names", () => {
  it("are short and plain", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36 Edg/126.0")).toBe("Edge on Windows");
    expect(deviceLabel("")).toBe("This device");
  });
});
