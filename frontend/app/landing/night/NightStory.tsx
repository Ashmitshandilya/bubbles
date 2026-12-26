import { Anybody } from "next/font/google";
import Link from "next/link";
import { ScanRoot } from "../../../components/scan/Root";
import { ScanCursor } from "../../../components/scan/Cursor";
import { AppScreens } from "../AppScreens";
import { FOOTER_EMERGENCY } from "./data";
import { LandingRuntime } from "./LandingRuntime";
import { ScanReveals } from "./ScanReveals";
import { Chat } from "./chapters/Chat";
import { Features } from "./chapters/Features";
import { Final } from "./chapters/Final";
import { Hero } from "./chapters/Hero";
import { Learn } from "./chapters/Learn";
import { Marquee } from "./chapters/Marquee";
import { Nav, Rail } from "./chapters/Nav";
import { Noise } from "./chapters/Noise";
import { Play } from "./chapters/Play";
import { Scan } from "./chapters/Scan";
import { Trust } from "./chapters/Trust";
import { Why } from "./chapters/Why";
import "./night.css";

// Night's headlines are the italic cut of the display face. It is asked for here, so no other page downloads it.
const slant = Anybody({ subsets: ["latin"], style: "italic", axes: ["wdth"], variable: "--font-anybody-slant", display: "swap", preload: false });

/**
 * Switches the page from the still layout to the pinned, scroll-driven one before the first paint, so nothing jumps. Reduced motion and
 * Save-Data never get it, and a browser without script keeps the still page, which has every word on it.
 */
const MOTION_SCRIPT = `(function(){try{var d=document.documentElement,c=navigator.connection;if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&!(c&&c.saveData))d.setAttribute("data-ld-motion","")}catch(e){}})();`;

/*
 * The night story ("Night Scan"): a long, scroll-driven page.
 *
 *   hero → marquee → why today → noise → scan → features → play → talk → learns → trust → start
 *
 * Every chapter is server-rendered as a complete, readable section. With motion on (`html[data-ld-motion]`), the tall chapters pin and
 * their scroll progress drives the body, the chips, the slider and the chat; one fixed WebGL canvas (LandingRuntime) draws the x-ray
 * body. With reduced motion, Save-Data, no WebGL2 or no script, the same markup is a calm, normal page.
 */
export function NightStory() {
  return (
    <ScanRoot theme="dark" className="ld-root">
      <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />
      <div className={`ld ${slant.variable}`}>
        <a href="#main" className="ld-skip">Skip to content</a>
        <LandingRuntime />
        <ScanReveals />
        <Nav />
        <Rail />
        <main id="main" tabIndex={-1}>
          <Hero />
          <Marquee />
          <Why />
          <Noise />
          <Scan />
          <Features />
          <Play />
          <Chat />
          <Learn />
          <Trust />
          <section id="app" data-beat="app" data-pose="0,0,7,0,1" data-pose-m="0,0,9,0,1" className="ld-ch aps ld-app" aria-labelledby="ld-h-app">
            <div className="aps-head">
              <p className="ld-kick ld-mono">No mock-ups</p>
              <h2 id="ld-h-app" className="ld-disp">This is the thing itself.</h2>
              <p className="ld-sub">Today, your last 30 days, a chat and your tools.</p>
            </div>
            <AppScreens look="night" />
          </section>
          <Final />
        </main>
        <footer className="ld-footer ld-gut">
          <div>
            <Link href="/" className="ld-brand">bubbles</Link>
            <p>A health companion that listens, remembers and connects the dots. Not a medical device and never a diagnosis.</p>
          </div>
          <nav aria-label="Explore">
            <h2>Explore</h2>
            <Link href="/features">Features</Link>
            <Link href="/safety">Privacy and safety</Link>
            <Link href="/android">Android app</Link>
          </nav>
          <nav aria-label="Legal and contact">
            <h2>The small print</h2>
            <Link href="/login">Sign in</Link>
            <Link href="/privacy">Privacy notice</Link>
            <Link href="/terms">Terms</Link>
            <a href="mailto:hello@heybubbles.in">hello@heybubbles.in</a>
          </nav>
          <p className="ld-legal">
            <span>{FOOTER_EMERGENCY}</span>
            <span>Numbers on this page are sample data.</span>
          </p>
        </footer>
        <ScanCursor />
      </div>
    </ScanRoot>
  );
}
