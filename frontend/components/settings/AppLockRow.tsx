"use client";

// Settings > This device > App lock. A switch, how long the app may be out of sight, "Lock now", and the list of device locks on the
// account (so a lost or cleared device can be removed). All state and rules live in components/AppLock.tsx and app/lib/app-lock.ts.

import { useEffect } from "react";
import { useAppLock } from "../AppLock";
import { LOCK_MINUTES, SUPPORT_WORDS, lastUsedWords, minutesLabel } from "../../app/lib/app-lock";
import { BTN_SECONDARY } from "../hub/HubKit";

export function AppLockRow({ rowClass }: { rowClass: string }) {
  const { support, setting, locks, busy, error, enable, disable, setMinutes, lockNow, removeLock, refresh } = useAppLock();

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const on = setting.on;
  return (
    <>
      <div className={rowClass}>
        <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
          <span id="lock-label">App lock</span>
          <span id="lock-hint" className="block text-body-sm font-normal text-muted">
            {support === "ready" || support === "checking"
              ? "Ask for this device's fingerprint, face or screen PIN to open Bubbles after it has been out of sight. Your fingerprint, face and PIN stay on the device."
              : SUPPORT_WORDS[support]}
          </span>
          {error && <span role="alert" className="block text-body-sm font-bold text-bubbles-pink-deep">{error}</span>}
        </dt>
        <dd className="m-0">
          {support === "ready" && (
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-labelledby="lock-label"
              aria-describedby="lock-hint"
              disabled={busy}
              onClick={() => void (on ? disable() : enable())}
              className="bubbles-press inline-flex min-h-[44px] items-center gap-3 rounded-full px-1 disabled:opacity-60"
            >
              <span className="text-body-sm font-bold text-muted">{busy ? "Checking…" : on ? "On" : "Off"}</span>
              <span aria-hidden="true" className={`relative block h-7 w-12 rounded-full border transition-colors ${on ? "border-bubbles-pink-ink bg-bubbles-pink-ink" : "border-ink-faint bg-surface"}`}>
                <span className={`absolute left-0 top-1 block h-4 w-4 rounded-full transition-transform motion-reduce:transition-none ${on ? "translate-x-6 bg-surface" : "translate-x-1 bg-ink-faint"}`} />
              </span>
            </button>
          )}
        </dd>
      </div>
      {on && (
        <div className={rowClass}>
          <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
            <span id="lock-after-label">Lock after</span>
            <span className="block text-body-sm font-normal text-muted">How long Bubbles can be out of sight before it asks again.</span>
          </dt>
          <dd className="m-0 flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-labelledby="lock-after-label" className="flex flex-wrap gap-2">
              {LOCK_MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={setting.minutes === m}
                  onClick={() => setMinutes(m)}
                  className={`min-h-[44px] rounded-full border-2 px-4 text-body-sm font-bold ${setting.minutes === m ? "border-brand bg-brand-muted text-bubbles-pink-deep" : "border-line-strong text-ink hover:border-bubbles-grape"}`}
                >
                  {minutesLabel(m)}
                </button>
              ))}
            </div>
            <button type="button" onClick={lockNow} className={BTN_SECONDARY}>Lock now</button>
          </dd>
        </div>
      )}
      {locks.length > 0 && (
        <div className={rowClass}>
          <dt className="min-w-0 max-w-[26rem] font-bold text-ink">
            <span id="locks-label">Devices with a lock</span>
            <span className="block text-body-sm font-normal text-muted">Remove one you no longer use. You can have up to 5.</span>
          </dt>
          <dd className="m-0 w-full sm:w-auto">
            <ul aria-labelledby="locks-label" className="m-0 flex list-none flex-col gap-2 p-0">
              {locks.map((lock) => (
                <li key={lock.id} className="flex flex-wrap items-center justify-between gap-3">
                  <span className="min-w-0 text-body-sm text-ink">
                    <strong className="font-extrabold">{lock.name}</strong>
                    {lock.id === setting.credId && <span className="ml-2 text-muted">This device</span>}
                    <span className="block text-muted">{lastUsedWords(lock.last_used, Date.now())}</span>
                  </span>
                  <button type="button" disabled={busy} onClick={() => void removeLock(lock.id)} aria-label={`Remove the lock on ${lock.name}`} className={BTN_SECONDARY}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      )}
    </>
  );
}
