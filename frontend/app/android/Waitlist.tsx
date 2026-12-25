"use client";

import { useState } from "react";
import { publicFetch } from "../../lib/public-api";
import { CONSENT_TEXT, CONSENT_VERSION, looksLikeEmail, waitlistReply } from "./waitlist";

const FIELD = "w-full rounded-[16px] border border-line bg-surface px-4 py-3 text-body text-ink";
const BUTTON = "bubbles-press inline-flex min-h-[48px] items-center justify-center rounded-full bg-bubbles-pink-ink px-6 font-extrabold text-on-brand disabled:opacity-60";

/** "Email me when it is on Google Play": one email, kept only for that. Removing the address is on the same page. */
export function Waitlist() {
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!looksLikeEmail(email)) return setResult(waitlistReply(422));
    if (!removing && !agreed) return setResult(waitlistReply(422));
    setBusy(true);
    try {
      const res = await publicFetch(removing ? "/waitlist/android/remove" : "/waitlist/android", {
        method: "POST",
        body: JSON.stringify(removing ? { email: email.trim() } : { email: email.trim(), consent: true, consent_version: CONSENT_VERSION }),
      });
      const data = (await res.json().catch(() => ({}))) as { saved?: boolean };
      setResult(removing && res.ok ? { ok: true, text: "Done. Your address is removed." } : waitlistReply(res.status, data.saved));
      if (res.ok) setEmail("");
    } catch {
      setResult(waitlistReply(0));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 text-left" aria-labelledby="waitlist-title" noValidate>
      <h3 id="waitlist-title" className="m-0 text-h4">{removing ? "Remove my address" : "Email me when it is on Google Play"}</h3>
      <label className="flex flex-col gap-1 text-body-sm font-extrabold">
        Email
        <input type="email" autoComplete="email" inputMode="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      </label>
      {!removing && (
        <label className="flex min-h-[44px] items-start gap-3 text-body-sm font-semibold text-ink-soft">
          <input type="checkbox" className="mt-1 h-5 w-5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>{CONSENT_TEXT}</span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={BUTTON}>{removing ? "Remove" : "Tell me"}</button>
        <button type="button" className="min-h-[44px] text-body-sm font-extrabold text-bubbles-pink-ink underline underline-offset-2" onClick={() => { setRemoving(!removing); setResult(null); }}>
          {removing ? "Back" : "Already on the list? Remove my address"}
        </button>
      </div>
      <p className="m-0 min-h-[1.5rem] text-body-sm font-bold text-ink-soft" role="status" aria-live="polite">{result?.text ?? ""}</p>
    </form>
  );
}
