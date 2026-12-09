"use client";

// App lock. While it is on (Settings > This device), Bubbles asks for this device's own fingerprint, face or screen PIN after it has been
// out of sight for 1, 5 or 15 minutes. The check is WebAuthn: the device signs a one-time challenge and the server checks the signature
// (backend/app_lock.py); no fingerprint, face or PIN ever reaches Bubbles. The setting lives on this device only (app/lib/app-lock.ts).
//
// It is a screen lock, not encryption: it keeps the next person who picks up an unlocked device out of the app. It never hides help: the
// lock screen always shows the crisis numbers. The sign-in session and the two-step check are not touched by it.
// While the app is out of sight the private values are blurred with the Privacy veil's rule, so the app switcher shows no numbers.

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isNativeApp } from "../lib/native";
import {
  LOCK_OFF, deviceLabel, readLockSetting, readSeen, shouldLock, writeLockSetting, writeSeen,
  hasDeviceCheck, hasWebAuthn, lockSupport, type LockMinutes, type LockSetting, type LockSupport,
} from "../app/lib/app-lock";
import { ServerRefusal, call, readLocks, troubleWords, type DeviceLock, type Fetcher } from "../app/lib/app-lock-call";

interface AppLockValue {
  support: LockSupport | "checking";
  setting: LockSetting;
  locked: boolean;
  locks: DeviceLock[];
  busy: boolean;
  error: string;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  setMinutes: (minutes: LockMinutes) => void;
  lockNow: () => void;
  removeLock: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const NONE: AppLockValue = {
  support: "checking", setting: LOCK_OFF, locked: false, locks: [], busy: false, error: "",
  enable: async () => {}, disable: async () => {}, setMinutes: () => {}, lockNow: () => {}, removeLock: async () => {}, refresh: async () => {},
};
const AppLockContext = createContext<AppLockValue>(NONE);

export const useAppLock = () => useContext(AppLockContext);

// Only loaded when the app really locks.
const LockScreen = dynamic(() => import("./LockScreen").then((m) => m.LockScreen), { ssr: false });

const HEARTBEAT_MS = 15_000;

function local(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function AppLockProvider({
  children, fetchBubbles, signedIn, epoch, signOut,
}: {
  children: ReactNode;
  fetchBubbles: Fetcher;
  /** A person is signed in (and known). The lock never shows before that. */
  signedIn: boolean;
  /** The sign-in this page belongs to (changes with each password sign-in, not with a token refresh). */
  epoch: string | null;
  signOut: () => Promise<void>;
}) {
  const [setting, setSetting] = useState<LockSetting>(LOCK_OFF);
  const [support, setSupport] = useState<LockSupport | "checking">("checking");
  const [locked, setLocked] = useState(false);
  const [locks, setLocks] = useState<DeviceLock[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const settingRef = useRef(setting);
  settingRef.current = setting;
  const checked = useRef(false);

  // The saved choice and what this device can do are read after mount, so the server and first paint always match.
  useEffect(() => {
    setSetting(readLockSetting(local()));
    let cancelled = false;
    const base = { native: isNativeApp, hasWebAuthn: hasWebAuthn() };
    if (isNativeApp || !base.hasWebAuthn) setSupport(lockSupport({ ...base, platformCheck: null }));
    else void hasDeviceCheck().then((platformCheck) => !cancelled && setSupport(lockSupport({ ...base, platformCheck })));
    return () => {
      cancelled = true;
    };
  }, []);

  const lockIfDue = useCallback(
    (trigger: "open" | "back") => {
      const current = settingRef.current;
      if (!current.on) return;
      if (shouldLock(current, readSeen(local()), Date.now(), epoch)) setLocked(true);
      else if (trigger === "open") writeSeen(local(), { at: Date.now(), epoch });
    },
    [epoch],
  );

  // On open: decide once, as soon as the person and the setting are both known.
  useEffect(() => {
    if (!signedIn || checked.current) return;
    const stored = readLockSetting(local());
    settingRef.current = stored;
    checked.current = true;
    setSetting(stored);
    lockIfDue("open");
  }, [signedIn, lockIfDue]);

  // While on: remember when the app was last in view, cover private values while it is away, and lock when it comes back after the chosen time.
  useEffect(() => {
    if (!signedIn || !setting.on) return;
    const root = document.documentElement;
    const mark = () => {
      if (!locked) writeSeen(local(), { at: Date.now(), epoch });
    };
    const onVisibility = () => {
      if (document.hidden) {
        mark();
        root.setAttribute("data-app-lock-away", "");
      } else {
        root.removeAttribute("data-app-lock-away");
        lockIfDue("back");
      }
    };
    const timer = window.setInterval(() => !document.hidden && mark(), HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", mark);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", mark);
      root.removeAttribute("data-app-lock-away");
    };
  }, [signedIn, setting.on, locked, epoch, lockIfDue]);

  const remember = useCallback((next: LockSetting) => {
    setSetting(next);
    settingRef.current = next;
    writeLockSetting(local(), next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setLocks(readLocks(await call(fetchBubbles, "/me/app-lock")));
    } catch {
      /* the list stays as it was; the switch still works */
    }
  }, [fetchBubbles]);

  const enable = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const { creationOptions, registrationJson } = await import("../app/lib/webauthn");   // only when someone turns the lock on
      const start = await call(fetchBubbles, "/me/app-lock/register/start", { method: "POST" });
      const made = await navigator.credentials.create({ publicKey: creationOptions(start.options) });
      if (!(made instanceof PublicKeyCredential)) throw new DOMException("No credential", "NotAllowedError");
      const done = await call(fetchBubbles, "/me/app-lock/register", {
        method: "POST",
        body: JSON.stringify({ credential: registrationJson(made), name: deviceLabel(navigator.userAgent) }),
      });
      const credId = typeof done.id === "string" ? done.id : null;
      if (!credId) throw new ServerRefusal(500, "That did not work. Please try again.");
      writeSeen(local(), { at: Date.now(), epoch });
      remember({ on: true, minutes: settingRef.current.minutes, credId });
      setLocks(readLocks(done));
    } catch (e) {
      setError(troubleWords(e, "setup"));
    } finally {
      setBusy(false);
    }
  }, [fetchBubbles, epoch, remember]);

  const removeLock = useCallback(
    async (id: string) => {
      setBusy(true);
      setError("");
      try {
        setLocks(readLocks(await call(fetchBubbles, `/me/app-lock/${encodeURIComponent(id)}`, { method: "DELETE" })));
        if (settingRef.current.credId === id) remember(LOCK_OFF);
      } catch (e) {
        setError(troubleWords(e, "setup"));
      } finally {
        setBusy(false);
      }
    },
    [fetchBubbles, remember],
  );

  const disable = useCallback(async () => {
    const id = settingRef.current.credId;
    if (id) await removeLock(id);
    remember(LOCK_OFF);
  }, [removeLock, remember]);

  const setMinutes = useCallback((minutes: LockMinutes) => remember({ ...settingRef.current, minutes }), [remember]);
  const lockNow = useCallback(() => {
    if (settingRef.current.on) setLocked(true);
  }, []);

  const value = useMemo<AppLockValue>(
    () => ({ support, setting, locked, locks, busy, error, enable, disable, setMinutes, lockNow, removeLock, refresh }),
    [support, setting, locked, locks, busy, error, enable, disable, setMinutes, lockNow, removeLock, refresh],
  );

  const unlocked = useCallback(() => {
    writeSeen(local(), { at: Date.now(), epoch });
    setLocked(false);
  }, [epoch]);

  const goneLock = useCallback(() => {
    remember(LOCK_OFF);
    setLocked(false);
  }, [remember]);

  return (
    <AppLockContext.Provider value={value}>
      {children}
      {signedIn && locked && setting.credId && <LockScreen fetchBubbles={fetchBubbles} onUnlocked={unlocked} onGone={goneLock} signOut={signOut} />}
    </AppLockContext.Provider>
  );
}
