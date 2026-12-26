"use client";

// The hero's working demo: pick how you feel and read the answer the way Bubbles lays it out. All sample data, no network.
import { useState } from "react";
import { WHY_EXAMPLES, WHY_SAFETY } from "./data";
import "./why.css";

const LEVEL_WORD = { low: "lower than usual", usual: "about usual", high: "higher than usual" } as const;

export function WhyCard() {
  const [key, setKey] = useState<string>(WHY_EXAMPLES[0].key);
  const day = WHY_EXAMPLES.find((e) => e.key === key) ?? WHY_EXAMPLES[0];
  return (
    <div className="lp-card lp-why">
      <div className="lp-why-head">
        <p className="lp-eyebrow">Why today? · sample data</p>
        <div className="lp-chips" role="group" aria-label="Choose a sample day">
          {WHY_EXAMPLES.map((e) => (
            <button key={e.key} type="button" className="lp-chip" aria-pressed={e.key === day.key} onClick={() => setKey(e.key)}>
              {e.ask}
            </button>
          ))}
        </div>
      </div>
      {/* Every answer is laid in the same grid cell, so the card keeps one height and nothing below it moves. */}
      <div className="lp-why-stack" aria-live="polite">
        {WHY_EXAMPLES.map((e) => (
          <div key={e.key} className="lp-why-answer" data-on={e.key === day.key ? "" : undefined}>
            <p className="lp-why-feeling">{e.feeling}</p>
            <ul className="lp-rows">
              {e.changed.map((c) => (
                <li key={c.name} className="lp-row" data-level={c.level}>
                  <span className="lp-row-name">{c.name}</span>
                  <span className="lp-row-value">
                    <b>{c.today}</b> <span>usual {c.usual}</span>
                  </span>
                  <span className="lp-meter" aria-hidden="true">
                    <i style={{ left: `${c.at * 100}%` }} />
                  </span>
                  <span className="lp-sr">{LEVEL_WORD[c.level]}</span>
                </li>
              ))}
            </ul>
            <p className="lp-before">
              <span>Seen before</span>
              {e.before}
            </p>
            <p className="lp-gapline">{e.gap}</p>
            <p className="lp-step">
              <span>One thing to try</span>
              {e.step}
            </p>
          </div>
        ))}
      </div>
      <p className="lp-safety">{WHY_SAFETY}</p>
    </div>
  );
}
