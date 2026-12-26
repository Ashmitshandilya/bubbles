import Link from "next/link";
import type { ReactNode } from "react";
import { ScanRoot } from "../../components/scan/Root";
import { ScanPage } from "../../components/scan/Layout";
import { ThemeToggle } from "../../components/ThemeToggle";
import { FOOTER_EMERGENCY } from "./data";

/** The shell of the public information pages (/features, /safety): the Night Scan look, a way home, and the same footer links as the front page. */
export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <ScanRoot theme="auto">
      <header className="mx-auto flex w-full max-w-[72rem] flex-wrap items-center justify-between gap-x-4 px-4 py-4 sm:px-6">
        <Link href="/" className="sc-disp inline-flex min-h-[44px] items-center text-lg" aria-label="Bubbles home">
          bubbles
        </Link>
        <nav aria-label="Public pages" className="flex flex-wrap items-center gap-x-5 text-sm" style={{ color: "var(--scan-muted)" }}>
          <Link href="/features" className="inline-flex min-h-[44px] items-center">Features</Link>
          <Link href="/safety" className="inline-flex min-h-[44px] items-center">Safety</Link>
          <Link href="/android" className="inline-flex min-h-[44px] items-center">Android</Link>
          <ThemeToggle className="sc-icon-btn" />
          <Link href="/login?mode=signup" className="sc-btn sc-btn--primary sc-soft">Start with Bubbles</Link>
        </nav>
      </header>
      <ScanPage>{children}</ScanPage>
      <footer className="mx-auto w-full max-w-[44rem] px-4 pb-16 text-sm sm:px-6" style={{ color: "var(--scan-muted)" }}>
        <p className="m-0">{FOOTER_EMERGENCY}</p>
        <p className="mt-2">
          <Link href="/privacy" className="underline">Privacy notice</Link> · <Link href="/terms" className="underline">Terms</Link> · <a href="mailto:hello@heybubbles.in" className="underline">hello@heybubbles.in</a>
        </p>
      </footer>
    </ScanRoot>
  );
}
