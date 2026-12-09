import Link from "next/link";
import { ScanRoot } from "../components/scan/Root";
import { BubblesLogo } from "./landing/BubblesMark";
import { IntroSlides } from "./IntroSlides";

/*
 * The Android app's first screen for signed-out people (NativeEntry shows it at "/"). Same Night Scan look as the website's
 * landing (kit root, tokens, soap-film bubbles in plain CSS), with three swipeable intro cards (IntroSlides) instead of the
 * website's story. No WebGL and no mascot, so cheap phones stay smooth; every animation here is off under reduced motion
 * and Pause motion (globals.css, html[data-native] .nw*).
 * Rendered on the server and handed to NativeEntry, so none of it ships in a client chunk beyond the kit root.
 */

export function NativeWelcome() {
  return (
    <ScanRoot theme="auto">
      <main className="nw">
        <BubblesLogo size={34} className="nw-logo" />
        <div className="nw-figure" aria-hidden="true">
          <span className="nw-soap nw-soap--a" />
          <span className="nw-soap nw-soap--b" />
          <span className="nw-soap nw-soap--c" />
        </div>
        <div className="nw-copy">
          <IntroSlides />
        </div>
        <div className="nw-actions">
          <Link href="/login?mode=signup" className="sc-btn sc-btn--primary nw-cta">
            Get started
          </Link>
          <Link href="/login" className="sc-btn sc-btn--secondary nw-cta">
            I already have an account
          </Link>
          <p className="nw-fine">Bubbles is a wellness companion and does not diagnose.</p>
        </div>
      </main>
    </ScanRoot>
  );
}
