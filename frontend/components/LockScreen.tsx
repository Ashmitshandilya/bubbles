"use client";

// The face of the app lock: a modal dialog, so everything behind it is out of reach of touch, keyboard and screen readers. Loaded only when
// the app actually locks (components/AppLock.tsx), so no page pays for it.

import { useEffect, useRef, useState } from "react";
import { CRISIS_NOTE } from "../app/mind/copy";
import { telHref } from "../app/lib/safe-harbor";
import { unlockFailure, type UnlockFailure } from "../app/lib/app-lock";
import { ServerRefusal, call, troubleWords, type Fetcher } from "../app/lib/app-lock-call";
import { assertionJson, requestOptions } from "../app/lib/webauthn";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bubbles-grape";
const PRIMARY = `bubbles-press inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-ink px-6 text-body font-extrabold text-blush disabled:opacity-60 ${ring}`;
const SECONDARY = `bubbles-press inline-flex min-h-[48px] w-full items-center justify-center rounded-full border border-line-strong bg-transparent px-6 text-body font-extrabold text-ink hover:border-ink disabled:opacity-60 ${ring}`;
const CALL = `bubbles-press inline-flex min-h-[48px] w-full items-center justify-center rounded-full border border-line-strong bg-transparent px-5 text-body font-extrabold text-ink no-underline hover:border-ink ${ring}`;

/** Help that is always on the lock screen: the same crisis words as Mind, and two tap-to-call links. A link only; nothing dials by itself. */
export function LockHelp() {
  return (
    <section aria-labelledby="lock-help-title" className="flex flex-col gap-3 border-t border-line pt-5">
      <h2 id="lock-help-title" className="m-0 font-display text-h4 font-semibold">
        Get help now
      </h2>
      <p className="m-0 text-body-sm text-ink-soft">{CRISIS_NOTE}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <a href={telHref("112") ?? "tel:112"} className={CALL}>Call 112</a>
        <a href={telHref("14416") ?? "tel:14416"} className={CALL}>Call Tele-MANAS 14416</a>
      </div>
    </section>
  );
}

const FAILURE_WORDS: Record<UnlockFailure, string> = {
  retry: "That did not unlock Bubbles. Please try again.",
  paused: "Too many tries. Please wait a few minutes, or sign in again.",
  gone: "This device's lock was removed. Sign in again to continue.",
};

export function LockScreen({
  fetchBubbles, onUnlocked, onGone, signOut,
}: {
  fetchBubbles: Fetcher;
  onUnlocked: () => void;
  onGone: () => void;
  signOut: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function unlock() {
    setBusy(true);
    setMessage("");
    try {
      const start = await call(fetchBubbles, "/me/app-lock/unlock/start", { method: "POST" });
      const got = await navigator.credentials.get({ publicKey: requestOptions(start.options) });
      if (!(got instanceof PublicKeyCredential)) throw new DOMException("No credential", "NotAllowedError");
      await call(fetchBubbles, "/me/app-lock/unlock", { method: "POST", body: JSON.stringify({ credential: assertionJson(got) }) });
      onUnlocked();
      return;
    } catch (e) {
      if (e instanceof ServerRefusal) {
        const kind = unlockFailure(e.status);
        if (kind === "gone") onGone();
        setPaused(kind === "paused");
        setMessage(kind === "retry" ? e.message || FAILURE_WORDS.retry : FAILURE_WORDS[kind]);
      } else {
        setMessage(troubleWords(e, "unlock"));
      }
    }
    setBusy(false);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="lock-title"
      aria-describedby="lock-hint"
      onCancel={(e) => e.preventDefault()}
      className="m-0 h-dvh max-h-none w-dvw max-w-none overflow-y-auto border-0 bg-surface p-0 text-ink backdrop:bg-surface"
    >
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-6 px-5 py-8">
        <div className="flex flex-col gap-2">
          <h1 id="lock-title" className="m-0 font-display text-h2 font-semibold">
            Bubbles is locked
          </h1>
          <p id="lock-hint" className="m-0 text-body text-ink-soft">
            Use your fingerprint, face or screen PIN to open it.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          {!paused && (
            <button type="button" onClick={() => void unlock()} disabled={busy} autoFocus className={PRIMARY}>
              {busy ? "Checking…" : "Unlock"}
            </button>
          )}
          <p role="status" className="m-0 min-h-[1.5rem] text-body-sm font-bold text-ink">{message}</p>
          <button type="button" onClick={() => void signOut()} className={SECONDARY}>
            Sign in again
          </button>
        </div>
        <LockHelp />
      </div>
    </dialog>
  );
}
