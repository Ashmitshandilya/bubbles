"use client";

// Chapter 7: a phone chat that streams a reply sentence by sentence as you scroll, with the five promises of Talk beside it.
// The numbers in the reply are drawn into it (a small bar pair), and anything Bubbles noticed is asked, never assumed.
import { useMotionValueEvent } from "motion/react";
import { useRef, useState } from "react";
import { CHAT_BUBBLES, CHAT_STEPS, MOOD_SERIES, SLEEP_SERIES } from "../data";
import { chatShown } from "../logic";
import { useChapterProgress, useMotionMode } from "./hooks";

const ITEMS = 7; // you, typing, three sentences, the chart, the "noticed" card
const STEP_OF = [0, 1, 2, 2, 2, 3, 4];

function Pair() {
  const sleep = SLEEP_SERIES.slice(-7);
  const mood = MOOD_SERIES.slice(-7);
  return (
    <div className="ld-pair" aria-hidden="true">
      {sleep.map((v, j) => (
        <div key={j}>
          <i className={v === null ? "ld-g" : ""} style={{ height: `${v === null ? 6 : (v / 9) * 100}%` }} />
          <i className={mood[j] === null ? "ld-g" : "ld-m"} style={{ height: `${mood[j] === null ? 6 : ((mood[j] as number) / 10) * 100}%` }} />
        </div>
      ))}
    </div>
  );
}

export function Chat() {
  const section = useRef<HTMLElement>(null);
  const progress = useChapterProgress(section);
  const mode = useMotionMode();
  const [shown, setShown] = useState(0);
  useMotionValueEvent(progress, "change", (p) => setShown(chatShown(p, ITEMS)));
  const on = (i: number) => !mode || i < shown;
  const step = !mode ? -1 : shown <= 1 ? 0 : STEP_OF[Math.min(shown, ITEMS) - 1];
  return (
    <section ref={section} id="chat" data-ch="chat" data-beat="talk" data-pose="0,0,7,0,1" data-pose-m="0,0,9,0,1" className="ld-ch ld-tall ld-chat" aria-labelledby="ld-h-chat">
      <div className="ld-stage ld-gut">
        <div>
          <p className="ld-kick ld-mono">Live replies</p>
          <h2 id="ld-h-chat" className="ld-disp">Answers that arrive as they&apos;re checked.</h2>
          <p className="ld-sub">No wall of text after a long wait. You see each sentence the moment it has passed the safety checks.</p>
          <ol className="ld-steps">
            {CHAT_STEPS.map((s, i) => (
              <li key={s} data-n={i + 1} className={!mode || i === step || (shown === 2 && i === 1) ? "ld-on" : ""}>
                {s}
              </li>
            ))}
          </ol>
        </div>
        <div className="ld-phone" role="group" aria-label="Sample conversation">
          <div className="ld-notch" aria-hidden="true" />
          <div className="ld-sb ld-mono" aria-hidden="true"><span>9:41</span><span>5G</span></div>
          <div className="ld-phd">
            <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
              <circle cx="16" cy="16" r="13" fill="none" stroke="var(--scan-accent)" strokeWidth="1.6" />
              <circle cx="16" cy="16" r="6.5" fill="var(--scan-accent)" opacity=".85" />
              <circle cx="23.5" cy="9" r="2.6" fill="var(--scan-pink)" />
            </svg>
            <div>
              <b>Bubbles</b>
              <small>Knows your last 30 days</small>
            </div>
          </div>
          <div className="ld-th">
            <div className={`ld-it ld-bub ld-me${on(0) ? " ld-on" : ""}`}>I&apos;ve slept badly all week. Is that why I feel low?</div>
            <div className={`ld-it ld-typing${mode && shown === 2 ? " ld-on" : ""}`} aria-hidden="true"><i /><i /><i /></div>
            {CHAT_BUBBLES.map((t, i) => (
              <div key={t} className={`ld-it ld-bub ld-bot${on(2 + i) ? " ld-on" : ""}`}>{t}</div>
            ))}
            <div className={`ld-it ld-blk${on(5) ? " ld-on" : ""}`}>
              <small>Your last 7 days: sleep and mood</small>
              <Pair />
              <small>A grey bar is a day with no log.</small>
            </div>
            <div className={`ld-it ld-blk${on(6) ? " ld-on" : ""}`}>
              <small>Noticed in this chat</small>
              <p>Sleep: poor, most of this week</p>
              <div className="ld-mini">
                <button type="button">Keep</button>
                <button type="button">Not right</button>
              </div>
            </div>
          </div>
          <div className="ld-cmp">Message Bubbles</div>
        </div>
      </div>
    </section>
  );
}
