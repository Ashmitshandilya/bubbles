import Link from "next/link";
import { ThemeToggle } from "../../components/ThemeToggle";
import { AuthCta } from "./AuthCta";
import { ALSO_INSIDE, FEATURES, FOOTER_EMERGENCY, GUESSES, LEDE, SAID_TAGS, SAY_IT, TRUST } from "./data";
import { Week } from "./Week";
import { WhyCard } from "./WhyCard";
import "./landing.css";

/**
 * The Bubbles landing page: one question ("Why do I feel like this today?"), answered on the page with sample data, then how the
 * answer is made. It is plain HTML, CSS and SVG: no WebGL, no canvas, no animation loop and no scroll listener, so it stays smooth on
 * a modest Windows laptop. Text is only ever laid out in normal grid flow, so it cannot run into anything. Day and night use the same
 * tokens as the app (app/tokens.css).
 */
export function Landing() {
  const held = GUESSES.filter(Boolean).length;
  return (
    <div className="lp">
      <a href="#main" className="lp-skip">Skip to content</a>
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-row">
          <Link href="/" className="lp-brand" aria-label="Bubbles home">
            <span className="lp-mark" aria-hidden="true" />
            bubbles
          </Link>
          <nav className="lp-links" aria-label="Sections">
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#trust">Safety</a>
          </nav>
          <ThemeToggle className="lp-icon" />
          <AuthCta variant="nav" />
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section id="hero" className="lp-wrap lp-hero">
          <span className="lp-bubble lp-bubble--a" aria-hidden="true" />
          <span className="lp-bubble lp-bubble--b" aria-hidden="true" />
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">A health companion that connects the dots</p>
            <h1>
              Why do I feel <span className="lp-glow">like this</span> today?
            </h1>
            <p className="lp-lede">{LEDE}</p>
            <AuthCta variant="hero" />
            <p className="lp-small">No ads. No selling your data. You confirm symptoms and medicine before they are saved.</p>
          </div>
          <WhyCard />
        </section>

        <section id="how" className="lp-wrap lp-section" aria-labelledby="how-h">
          <h2 id="how-h">One sentence in. A connected day out.</h2>
          <ol className="lp-steps">
            <li className="lp-card lp-reveal">
              <p className="lp-num">1</p>
              <h3>Say it your way</h3>
              <p className="lp-said">{SAY_IT}</p>
              <ul className="lp-tags">
                {SAID_TAGS.map((t) => (
                  <li key={t.text} data-tone={t.tone}>
                    {t.text} <span>{t.note}</span>
                  </li>
                ))}
              </ul>
            </li>
            <li className="lp-card lp-reveal">
              <p className="lp-num">2</p>
              <h3>Bubbles reads it with the rest</h3>
              <p>Today is compared with your own usual, not with an average person. Sleep, mood, water, movement, symptoms and cycle are read side by side.</p>
              <p>What you have not logged is named as a gap.</p>
            </li>
            <li className="lp-card lp-reveal">
              <p className="lp-num">3</p>
              <h3>It checks its own guesses</h3>
              <p>A link is only spoken after your days keep showing it.</p>
              <ul className="lp-dots" aria-label={`Sample: a guess held ${held} of ${GUESSES.length} times`}>
                {GUESSES.map((g, i) => (
                  <li key={i} data-held={g ? "" : undefined} />
                ))}
              </ul>
              <p className="lp-held">
                <b>Held {held} of {GUESSES.length}</b> in this sample
              </p>
            </li>
          </ol>
        </section>

        <section className="lp-wrap lp-section lp-split" aria-labelledby="week-h">
          <div>
            <h2 id="week-h">Your week, read together.</h2>
            <p className="lp-lede">A short night, a dry afternoon and a low mood often sit on the same day. Bubbles puts them on one line so you can see it too.</p>
          </div>
          <Week />
        </section>

        <section id="features" className="lp-wrap lp-section" aria-labelledby="features-h">
          <h2 id="features-h">Everything you track, in one calm place.</h2>
          <ul className="lp-grid">
            {FEATURES.map((f) => (
              <li key={f.key} className="lp-card lp-reveal">
                <p className="lp-eyebrow">{f.name}</p>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </li>
            ))}
          </ul>
          <p className="lp-also-h">Also inside</p>
          <ul className="lp-also">
            {ALSO_INSIDE.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </section>

        <section id="trust" className="lp-wrap lp-section" aria-labelledby="trust-h">
          <h2 id="trust-h">Careful where it matters.</h2>
          <ul className="lp-grid lp-grid--two">
            {TRUST.map((t) => (
              <li key={t.title} className="lp-card lp-reveal">
                <h3>{t.title}</h3>
                <p>{t.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="start" className="lp-wrap lp-section lp-final" aria-labelledby="start-h">
          <span className="lp-bubble lp-bubble--c" aria-hidden="true" />
          <h2 id="start-h">Start with today.</h2>
          <p className="lp-lede">One line about how you slept is enough to begin.</p>
          <AuthCta variant="final" />
        </section>
      </main>

      <footer className="lp-wrap lp-footer">
        <div>
          <Link href="/" className="lp-brand">bubbles</Link>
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
        <p className="lp-legal">
          <span>{FOOTER_EMERGENCY}</span>
          <span>Numbers on this page are sample data.</span>
        </p>
      </footer>
    </div>
  );
}
