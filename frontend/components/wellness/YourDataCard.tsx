"use client";

// Settings: download everything Bubbles holds as JSON, delete the Fitness / Cycle / plan documents (two-step), or delete the whole
// account (two-step, DELETE /me/account: every document, every tracker entry, chats and the sign-in itself; then this device signs out).

import { useEffect, useRef, useState } from "react";
import { useAuth } from "../Providers";
import { BTN_PRIMARY, BTN_SECONDARY, CARD } from "../hub/HubKit";
import { ErrorNotice, LiveRegion, Notice } from "./ui";
import { useWellnessSend } from "./useWellness";
import { exportFilename, plural } from "../../app/lib/wellness-format";
import type { DeleteResult, ExportPayload } from "../../app/lib/wellness-types";
import { checklist, readableExport, readableFilename, type ChecklistItem } from "../../app/lib/export-readable";

export function YourDataCard() {
  const send = useWellnessSend();
  const [downloading, setDownloading] = useState<"readable" | "json" | null>(null);
  const [contents, setContents] = useState<ChecklistItem[]>([]);
  const [downloadError, setDownloadError] = useState("");
  const [downloaded, setDownloaded] = useState("");

  const [step, setStep] = useState<0 | 1>(0);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleted, setDeleted] = useState("");
  const typedRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (step === 1) typedRef.current?.focus();
  }, [step]);

  async function download(kind: "readable" | "json") {
    setDownloading(kind);
    setDownloadError("");
    setDownloaded("");
    const result = await send<ExportPayload>("/me/whole-health/export", "GET", undefined, { tz: false, timeoutMs: 60000 });
    setDownloading(null);
    if (!result.ok) return setDownloadError(result.message);
    const now = new Date();
    const filename = kind === "readable" ? readableFilename(now) : exportFilename(now);
    const body = kind === "readable" ? readableExport(result.data, now) : JSON.stringify(result.data, null, 2);
    const blob = new Blob([body], { type: kind === "readable" ? "text/html" : "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setContents(checklist(result.data));
    setDownloaded(`Downloaded ${plural(result.data.count, "item")} as ${filename}.`);
  }

  async function remove() {
    if (typed !== "DELETE") return;
    setDeleting(true);
    setDeleteError("");
    const result = await send<DeleteResult>("/me/whole-health/data?confirm=true", "DELETE", undefined, { tz: false, timeoutMs: 60000 });
    setDeleting(false);
    if (!result.ok) return setDeleteError(result.message);
    const copies = result.data.analytics_copies_removed ?? 0;
    setDeleted(`Deleted ${plural(result.data.deleted, "item")}${copies > 0 ? ` and ${plural(copies, "related analytics copy", "related analytics copies")}` : ""}. ${result.data.note ?? ""}`.trim());
    setStep(0);
    setTyped("");
    window.setTimeout(() => startRef.current?.focus(), 0);
  }

  return (
    <section id="your-data" aria-labelledby="your-data-title" className={`${CARD} scroll-mt-24 p-5 sm:p-6 lg:col-span-2`}>
      <h2 id="your-data-title" className="text-h3 text-ink">
        Your data
      </h2>
      <p className="mt-1 text-body-sm text-muted">Take a copy, remove your Fitness, Cycle and plan data, or delete your whole account.</p>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="m-0 font-display text-h4 text-default">Download my data</h3>
          <p className="m-0 text-body-sm text-muted">
            Everything Bubbles holds for you: every tracker (mood, sleep, water, meals, symptoms and body map, cycle, labs, medicines and the rest), your
            plans, journal and Mind check-ins, and your chats. The readable copy opens in any browser; the data file is the same thing for other apps.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={downloading !== null} onClick={() => void download("readable")} className={BTN_PRIMARY}>
              {downloading === "readable" ? "Preparing your copy…" : "Download a readable copy"}
            </button>
            <button type="button" disabled={downloading !== null} onClick={() => void download("json")} className={BTN_SECONDARY}>
              {downloading === "json" ? "Preparing your file…" : "Download the data file (JSON)"}
            </button>
          </div>
          <LiveRegion message={downloaded} />
          {downloaded && <p className="m-0 text-body-sm font-extrabold text-bubbles-mint-deep">{downloaded}</p>}
          {contents.length > 0 && (
            <div>
              <p className="m-0 text-body-sm font-extrabold text-ink">What is in it</p>
              <ul className="m-0 mt-1 grid list-none gap-1 p-0 text-body-sm text-ink sm:grid-cols-2">
                {contents.map((item) => (
                  <li key={item.label}>
                    <span aria-hidden="true">{item.state === "included" ? "✓ " : "! "}</span>
                    {item.label}: {item.state === "included" ? plural(item.count, "item") : item.state === "partial" ? `the newest ${plural(item.count, "item")}` : "could not be read this time"}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {downloadError && <ErrorNotice message={downloadError} />}
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="m-0 font-display text-h4 text-default">Delete my Fitness, Cycle and plan data</h3>
          <p className="m-0 text-body-sm text-muted">This removes everything in that file: Fitness plans and logs, Cycle days and settings, medicine schedules and dose records, journal entries, sleep goals and tags, your water garden and reminders. It can&apos;t be undone.</p>
          <p className="m-0 text-body-sm text-muted">
            It does <strong className="text-ink">not</strong> remove tracker entries such as sleep, hydration, mood, weight or symptoms, or your account. Consider downloading a copy first.
          </p>

          {step === 0 ? (
            <>
              <button ref={startRef} type="button" onClick={() => { setDeleted(""); setStep(1); }} className={`${BTN_SECONDARY} self-start`}>
                Delete my data…
              </button>
              <LiveRegion message={deleted} />
              {deleted && <p className="m-0 text-body-sm font-extrabold text-bubbles-mint-deep">{deleted}</p>}
            </>
          ) : (
            <div role="group" aria-labelledby="delete-confirm-title" className="flex flex-col gap-3 rounded-2xl border border-bubbles-pink-ink bg-tint-pink p-4">
              <p id="delete-confirm-title" className="m-0 font-extrabold text-ink">
                Step 2 of 2: type DELETE to confirm
              </p>
              <Notice tone="calm">Everything listed above will be removed for good.</Notice>
              <label htmlFor="delete-typed" className="text-body-sm font-extrabold text-ink">
                Type the word DELETE
              </label>
              <input
                id="delete-typed" ref={typedRef} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false}
                className="min-h-[48px] w-full rounded-[20px] border border-line-strong bg-surface px-4 py-2 text-body text-default focus:border-bubbles-grape"
              />
              {deleteError && <ErrorNotice message={deleteError} />}
              <div className="flex flex-wrap gap-3">
                <button type="button" disabled={typed !== "DELETE" || deleting} onClick={() => void remove()} className={BTN_PRIMARY}>
                  {deleting ? "Deleting…" : "Delete everything listed"}
                </button>
                <button type="button" onClick={() => { setStep(0); setTyped(""); setDeleteError(""); window.setTimeout(() => startRef.current?.focus(), 0); }} className={BTN_SECONDARY}>
                  Keep my data
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <DeleteAccount />
    </section>
  );
}

/** The whole account, in two steps. Nothing is claimed until the server says both the data and the sign-in are gone. */
function DeleteAccount() {
  const send = useWellnessSend();
  const { signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const typedRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) typedRef.current?.focus();
  }, [open]);

  async function remove() {
    if (typed !== "DELETE") return;
    setBusy(true);
    setError("");
    const result = await send<{ deleted?: boolean }>("/me/account?confirm=true", "DELETE", undefined, { tz: false, timeoutMs: 60000 });
    if (!result.ok) {
      setBusy(false);
      return setError(result.message);
    }
    await signOut();
  }

  return (
    <div className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
      <h3 id="delete-account-title" className="m-0 font-display text-h4 text-default">Delete my account</h3>
      <p className="m-0 text-body-sm text-muted">This removes everything Bubbles keeps about you: every tracker entry, your chats, plans, notes, family records and settings, and your sign-in. It can&apos;t be undone. Consider downloading a copy first.</p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className={`${BTN_SECONDARY} self-start`}>Delete my account…</button>
      ) : (
        <div role="group" aria-labelledby="delete-account-title" className="flex flex-col gap-3 rounded-2xl border border-bubbles-pink-ink bg-tint-pink p-4">
          <p className="m-0 font-extrabold text-ink">Step 2 of 2: type DELETE to delete your account</p>
          <label htmlFor="delete-account-typed" className="text-body-sm font-extrabold text-ink">Type the word DELETE</label>
          <input
            id="delete-account-typed" ref={typedRef} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false}
            className="min-h-[48px] w-full rounded-[20px] border border-line-strong bg-surface px-4 py-2 text-body text-default focus:border-bubbles-grape"
          />
          {error && <ErrorNotice message={error} />}
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={typed !== "DELETE" || busy} onClick={() => void remove()} className={BTN_PRIMARY}>{busy ? "Deleting…" : "Delete my account"}</button>
            <button type="button" onClick={() => { setOpen(false); setTyped(""); setError(""); }} className={BTN_SECONDARY}>Keep my account</button>
          </div>
        </div>
      )}
    </div>
  );
}
