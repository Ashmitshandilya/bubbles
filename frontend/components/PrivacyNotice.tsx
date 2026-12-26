"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NOTICE_TEXT, browserStore, dismissNotice, noticeBelongsOn, shouldShowNotice } from "../app/lib/privacy-notice";

/** One small notice about browser storage, shown once per browser. It never blocks the page and takes no focus. */
export function PrivacyNotice() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() ?? "";

  // Read the stored choice after mount so the server and the first client render agree (nothing is shown until then).
  useEffect(() => {
    setOpen(shouldShowNotice(browserStore()));
  }, []);

  // Only on the pages a new visitor sees. Signed-in screens are full of controls the notice would cover, and nearly everyone reaches them through the sign-in page.
  if (!open || !noticeBelongsOn(pathname)) return null;

  // Kept low and small: a first visit must still show the page's buttons above it. On the front page it is a slim bar along the
  // bottom edge on wide screens.
  const slim = pathname === "/";
  return (
    <section
      aria-label="Privacy notice"
      className={`bubbles-rise fixed bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] left-2 right-2 z-50 flex items-center gap-3 rounded-[18px] border border-line bg-surface py-2 pl-3 pr-2 shadow-md sm:left-4 sm:right-auto sm:max-w-md lg:bottom-4 ${
        slim ? "md:right-4 md:max-w-none md:justify-between md:gap-6" : ""
      }`}
    >
      <p className="m-0 text-caption font-semibold leading-snug text-ink-soft">
        {NOTICE_TEXT}{" "}
        <Link href="/privacy" className="font-extrabold text-bubbles-pink-ink underline">
          Read the privacy policy
        </Link>
      </p>
      <button
        type="button"
        onClick={() => {
          dismissNotice(browserStore());
          setOpen(false);
        }}
        className="bubbles-press inline-flex min-h-[44px] shrink-0 items-center rounded-full bg-bubbles-pink-ink px-4 text-body-sm font-extrabold text-on-brand"
      >
        Got it
      </button>
    </section>
  );
}
