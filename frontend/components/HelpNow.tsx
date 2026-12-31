"use client";

// Help now: one tap from the app bar on every app page (and from search), a sheet of the India numbers with a Call link each.
// It needs no network and no AI: it works when the chat is out of replies or the phone is offline. Nothing is recorded.

import { useEffect, useRef, useState } from "react";
import { HELP_EVENT, HELP_LINES, telLink } from "../app/lib/help-lines";

const CALL =
  "bubbles-press inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-body-sm font-extrabold text-ink no-underline";

export function HelpNowButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(HELP_EVENT))}
      aria-haspopup="dialog"
      aria-label="Help now: emergency and support numbers"
      className={`bubbles-press flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-tint-urgent px-3 text-body-sm font-extrabold text-ink ${className}`}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" focusable="false">
        <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
      </svg>
      <span aria-hidden="true" className="max-[379px]:hidden">Help</span>
    </button>
  );
}

export function HelpNowSheet() {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function show() {
      // Two sheets can be mounted (the app bar's, and Talk's phone header's while the app bar is hidden there): only one on screen answers.
      const parent = dialogRef.current?.parentElement;
      if (parent && parent.getClientRects().length === 0) return;
      const other = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (other && other !== dialogRef.current) other.close();   // search hands over to this sheet
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen(true);
    }
    window.addEventListener(HELP_EVENT, show);
    return () => window.removeEventListener(HELP_EVENT, show);
  }, []);

  // No cleanup that closes the dialog: under StrictMode the async `close` event would re-close it (same as AskBubbles).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="help-now-title"
      onClose={() => {
        setOpen(false);
        if (openerRef.current?.isConnected) openerRef.current.focus();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="mx-auto mb-0 mt-auto w-full max-w-none border-0 bg-transparent p-0 backdrop:bg-ink/40 sm:my-auto sm:w-[calc(100%-2rem)] sm:max-w-lg"
    >
      {open && (
        <div className="bubbles-rise flex max-h-[90dvh] flex-col gap-4 overflow-y-auto rounded-t-[24px] border border-line bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-5 text-ink sm:rounded-[24px] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="help-now-title" className="m-0 font-display text-h3 font-semibold">Help now</h2>
              <p className="m-0 text-body-sm text-ink">
                If you or someone near you is in danger, call 112. Every line here is free. Outside India, call your local emergency number.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-ink hover:text-ink"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Helplines in India">
            {HELP_LINES.map((line, i) => (
              <li
                key={line.id}
                className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl border px-4 py-3 ${i < 2 ? "border-line-strong bg-tint-urgent" : "border-line"}`}
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="m-0 font-extrabold">
                    {line.name} <span className="whitespace-nowrap">{line.number}</span>
                  </p>
                  <p className="m-0 text-body-sm text-ink">{line.note}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href={telLink(line.number)} className={CALL} aria-label={`Call ${line.name}, ${line.number}`}>
                    Call {line.number}
                  </a>
                  {line.alt && (
                    <a href={telLink(line.alt)} className={CALL} aria-label={`Call ${line.name} on ${line.alt}`}>
                      {line.alt}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="m-0 text-body-sm text-ink">
            Bubbles is not an emergency service. Your phone asks before it calls, and Bubbles does not keep a record of opening this.
          </p>
        </div>
      )}
    </dialog>
  );
}
