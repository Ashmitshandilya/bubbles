"use client";

// The Wrapped story: tap, swipe or use the arrow keys, with a pause for the timer. Motion follows plan 3.4: transform and opacity only, one easing family,
// nothing that loops. Reduced motion, Pause motion and Save-Data get the list instead (the same words, no timer, no movement), and the story can still be asked for.

import { HelpNowButton } from "../../components/HelpNow";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ScanButton, ScanLink } from "../../components/scan/Controls";
import { ChapterIndex } from "../../components/scan/Layout";
import { Milestone } from "../../components/scan/Milestone";
import { useScan } from "../../components/scan/Root";
import { DURATION, EASE_SCAN } from "../lib/scan-motion";
import { renderShareCard, shareLines, shareOrSave } from "./share";
import { SCREEN_MS, buildScreens, step, swipeDirection, tapDirection, type Card, type Screen, type Stat, type Wrapped } from "./story";

/** Animation is for people who have not asked for less: not reduced, not paused. */
export function useCalm(): boolean {
  const reduced = useReducedMotion();
  const { paused } = useScan();
  return !reduced && !paused;
}

const SIGNAL: Record<string, string> = {
  intro: "var(--scan-accent)",
  days: "var(--scan-accent)",
  logging: "var(--scan-accent)",
  month: "var(--scan-blue)",
  things: "var(--scan-water)",
  sleep: "var(--scan-sleep)",
  movement: "var(--scan-move)",
  links: "var(--scan-accent)",
  cycle: "var(--scan-cycle)",
  finale: "var(--scan-accent)",
};

// Where the bubbles sit (left %, top %, size px): out at the edges, so they never sit under a line of text.
const SETS: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [[78, 3, 72], [90, 14, 30], [8, 84, 44], [66, 86, 104], [92, 78, 24]],
  [[84, 4, 52], [4, 12, 30], [60, 87, 86], [12, 90, 26], [90, 70, 58]],
  [[6, 5, 38], [82, 8, 92], [78, 84, 52], [30, 92, 28], [93, 66, 24]],
];

function Bubbles({ id, index, calm }: { id: string; index: number; calm: boolean }) {
  const set = SETS[index % SETS.length];
  return (
    <div className="wr-bubbles" aria-hidden="true" style={{ ["--sig" as string]: SIGNAL[id] ?? SIGNAL.intro } as CSSProperties}>
      {set.map(([x, y, size], i) => (
        <motion.span
          key={i}
          className="wr-bubble"
          style={{ left: `${x}%`, top: `${y}%`, width: size, height: size }}
          initial={calm ? { y: 36, opacity: 0, scale: 0.85 } : false}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, ease: EASE_SCAN, delay: i * 0.06 }}
        />
      ))}
    </div>
  );
}

/** A number counts up once when its screen arrives; it never animates again, and never at all when motion is off. */
function CountUp({ value }: { value: number }) {
  const calm = useCalm();
  const mv = useMotionValue(calm ? 0 : value);
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString("en-IN"));
  useEffect(() => {
    if (!calm) {
      mv.set(value);
      return;
    }
    const run = animate(mv, value, { duration: DURATION.countUp, ease: EASE_SCAN });
    return () => run.stop();
  }, [value, calm, mv]);
  return <motion.span className="sc-mono" aria-label={value.toLocaleString("en-IN")}>{text}</motion.span>;
}

function Hero({ lead, title = false }: { lead: Stat; title?: boolean }) {
  const words = lead.number === null ? lead.text ?? lead.label : null;
  const long = words !== null && words.length > 5;
  return (
    <h2 className={`sc-disp sc-neon wr-hero${title ? " wr-hero--title" : words !== null && long ? " wr-hero--words" : ""}`} data-private>
      {lead.number !== null ? <CountUp value={lead.number} /> : words}
      {lead.number !== null && lead.unit && <span className="wr-unit">{lead.unit}</span>}
    </h2>
  );
}

function CardBody({ card, index = 0 }: { card: Card; index?: number }) {
  const calm = useCalm();
  return (
    <>
      <Bubbles id={card.id} index={index} calm={calm} />
      <p className="sc-label sc-kick">{card.kicker}</p>
      <Hero lead={card.lead} />
      <p className="wr-line" data-private>{card.line}</p>
      {card.items.length > 0 && (
        <ul className="wr-items" data-private>
          {card.items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      )}
      {card.stats.length > 0 && (
        <dl className="wr-stats" data-private>
          {card.stats.map((s) => (
            <div key={s.label}>
              <dt>{s.label}</dt>
              <dd>{s.number !== null ? s.number.toLocaleString("en-IN") : s.text}{s.number !== null && s.unit && <small>{s.unit}</small>}</dd>
            </div>
          ))}
        </dl>
      )}
      {card.note && <p className="wr-note">{card.note}</p>}
    </>
  );
}

function Finale({ wrapped, title, line, index }: { wrapped: Wrapped; title: string; line: string; index: number }) {
  const calm = useCalm();
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const has = shareLines(wrapped).length > 0;

  useEffect(() => {
    if (!has) return;
    let alive = true;
    let url: string | null = null;
    void renderShareCard(wrapped).then((b) => {
      if (!alive || !b) return;
      url = URL.createObjectURL(b);
      setBlob(b);
      setPreview(url);
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [wrapped, has]);

  async function share() {
    if (!blob) return;
    const result = await shareOrSave(blob, `bubbles-wrapped-${wrapped.year}.png`);
    setStatus(result === "shared" ? "Shared." : result === "saved" ? "Saved to your device." : result === "failed" ? "Could not save the card. Please try again." : "");
  }

  return (
    <div className="wr-finale">
      <Bubbles id="finale" index={index} calm={calm} />
      <p className="sc-label sc-kick">Bubbles Wrapped</p>
      <Milestone kind="wrapped-finale" celebrate>
        <h2 className="sc-disp sc-neon wr-hero wr-hero--title">{title}<span className="sc-pinkdot" aria-hidden="true" /></h2>
      </Milestone>
      <p className="wr-line">{line}</p>
      {has && (
        <div className="wr-finale-row">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a blob made on this device, never a hosted image
            <img className="wr-card-preview" src={preview} alt="Your share card: how often you were here, with no health details on it." width={176} height={313} />
          ) : (
            <span className="wr-card-preview" aria-hidden="true" />
          )}
          <div className="wr-actions" style={{ display: "grid", gap: "0.6rem" }}>
            <p className="wr-note">Made on this phone from a few counts of days. Nothing is uploaded, and no health details are on it.</p>
            <ScanButton onClick={() => void share()} disabled={!blob}>Share or save the card</ScanButton>
          </div>
        </div>
      )}
      <p className="wr-status" role="status" aria-live="polite">{status}</p>
      <div className="wr-actions">
        <ScanLink href="/dashboard" variant={has ? "secondary" : "primary"}>Back to Today</ScanLink>
      </div>
    </div>
  );
}

function ScreenBody({ screen, index, wrapped }: { screen: Screen; index: number; wrapped: Wrapped }) {
  const calm = useCalm();
  if (screen.kind === "card") return <CardBody card={screen.card} index={index} />;
  if (screen.kind === "finale") return <Finale wrapped={wrapped} title={screen.title} line={screen.line} index={index} />;
  return (
    <>
      <Bubbles id="intro" index={index} calm={calm} />
      <p className="sc-label sc-kick">Bubbles Wrapped</p>
      <h2 className="sc-disp sc-neon wr-hero wr-hero--title">{screen.title}<span className="sc-pinkdot" aria-hidden="true" /></h2>
      <p className="wr-intro-line">{screen.line}</p>
    </>
  );
}

const slide = {
  enter: (d: number) => ({ opacity: 0, x: d * 28 }),
  center: { opacity: 1, x: 0 },
  exit: (d: number) => ({ opacity: 0, x: d * -28 }),
};

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function Story({ wrapped, onList, onClose }: { wrapped: Wrapped; onList: () => void; onClose: () => void }) {
  const screens = buildScreens(wrapped);
  const last = screens.length - 1;
  const calm = useCalm();
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [playing, setPlaying] = useState(true);
  const [holding, setHolding] = useState(false);
  const [hidden, setHidden] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const autoplay = calm;
  const running = autoplay && playing && !holding && !hidden && index < last;

  const go = useCallback((d: 1 | -1) => {
    setIndex((i) => {
      const next = step(i, last + 1, d);
      if (next !== i) setDir(d);
      return next;
    });
  }, [last]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (document.querySelector("dialog[open]")) return;   // the Help now sheet is open: its own keys, and Escape closes only it
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Escape") onClose();
      else return;
      if (e.key !== "Escape") setPlaying(false);   // someone using the keys is reading at their own pace
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  const screen = screens[index];
  const label = screen.kind === "card" ? screen.card.kicker : screen.kind === "intro" ? "Introduction" : "The end";
  return (
    <div className="wr-shell">
      <header className="wr-top">
        <ol className="wr-bars" aria-hidden="true">
          {screens.map((s, i) => (
            <li key={s.id} data-state={i < index ? "done" : i === index ? "current" : "next"}>
              <i
                key={i === index ? `${index}-${autoplay}` : "idle"}
                className="wr-fill"
                {...(i === index && autoplay && index < last ? { "data-playing": "" } : {})}
                style={i === index ? ({ animationPlayState: running ? "running" : "paused", ["--wr-ms" as string]: `${SCREEN_MS}ms` } as CSSProperties) : undefined}
                onAnimationEnd={i === index ? () => go(1) : undefined}
              />
            </li>
          ))}
        </ol>
        <div className="wr-controls">
          <ChapterIndex index={index + 1} total={screens.length} label={label} />
          <div className="wr-ctl">
            {autoplay && index < last && (
              <button type="button" className="sc-icon-btn" aria-pressed={!playing} aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} onClick={() => setPlaying((p) => !p)}>
                {playing ? <Icon d="M8 5v14M16 5v14" /> : <Icon d="M7 5l12 7-12 7z" />}
              </button>
            )}
            <HelpNowButton />
            <button type="button" className="sc-icon-btn" aria-label="Close" title="Close" onClick={onClose}>
              <Icon d="m6 6 12 12M18 6 6 18" />
            </button>
          </div>
        </div>
      </header>

      <motion.div
        ref={stage}
        className="wr-stage"
        role="group"
        aria-roledescription="story"
        aria-label={`${wrapped.title}, screen ${index + 1} of ${screens.length}`}
        tabIndex={0}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.12}
        dragSnapToOrigin
        onPointerDown={() => setHolding(true)}
        onPointerUp={() => setHolding(false)}
        onPointerCancel={() => setHolding(false)}
        onTap={(event, info) => {
          setHolding(false);
          if ((event.target as Element | null)?.closest("button, a")) return;
          const rect = stage.current?.getBoundingClientRect();
          if (rect) go(tapDirection(info.point.x - window.scrollX, rect.left, rect.width));
        }}
        onDragEnd={(_, info) => {
          setHolding(false);
          const d = swipeDirection(info.offset.x, info.velocity.x);
          if (d) go(d);
        }}
      >
        <AnimatePresence initial={false} custom={dir}>
          <motion.section
            key={screen.id}
            className="wr-screen"
            custom={dir}
            variants={slide}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: DURATION.sheet + 0.04, ease: EASE_SCAN }}
            aria-label={label}
          >
            <ScreenBody screen={screen} index={index} wrapped={wrapped} />
          </motion.section>
        </AnimatePresence>
      </motion.div>
      <p className="sr-only" aria-live="polite">{`Screen ${index + 1} of ${screens.length}: ${label}`}</p>

      <footer className="wr-nav">
        <button type="button" className="sc-btn sc-btn--quiet" onClick={onList}>Read as a list</button>
        <div className="wr-nav-btns">
          <ScanButton variant="secondary" disabled={index === 0} onClick={() => go(-1)} aria-label="Previous screen">Back</ScanButton>
          <ScanButton disabled={index === last} onClick={() => go(1)} aria-label="Next screen">Next</ScanButton>
        </div>
      </footer>
    </div>
  );
}

/** The same screens one after another: no timer, no movement. For reduced motion, Pause motion, Save-Data and anyone who would rather scroll. */
export function ListView({ wrapped, onStory, canStory, onClose }: { wrapped: Wrapped; onStory: () => void; canStory: boolean; onClose: () => void }) {
  const screens = buildScreens(wrapped, true);
  return (
    <div className="wr-shell">
      <header className="wr-controls" style={{ paddingTop: "0.25rem" }}>
        <p className="sc-label sc-kick">Bubbles Wrapped</p>
        <div className="wr-ctl">
          <HelpNowButton />
          <button type="button" className="sc-icon-btn" aria-label="Close" title="Close" onClick={onClose}>
            <Icon d="m6 6 12 12M18 6 6 18" />
          </button>
        </div>
      </header>
      <div className="wr-list">
        {screens.map((s, i) => (
          <section key={s.id} aria-label={s.kind === "card" ? s.card.kicker : s.id === "intro" ? "Introduction" : "The end"}>
            <div className="wr-screen" style={{ position: "relative" }}>
              <ScreenBody screen={s} index={i} wrapped={wrapped} />
            </div>
          </section>
        ))}
      </div>
      {canStory && (
        <footer className="wr-nav">
          <button type="button" className="sc-btn sc-btn--quiet" onClick={onStory}>Tap through instead</button>
        </footer>
      )}
    </div>
  );
}
