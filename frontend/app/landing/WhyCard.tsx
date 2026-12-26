"use client";

// The hero's working demo: pick how you feel and read the answer the way Bubbles lays it out. All sample data, no network.
// When the card is scrolled to, the answer is put together in front of you: the logs drop in, the gap stays visibly empty, then
// the answer resolves. Its sentences have receipts: tap one to see the sample logs behind it.
import { useEffect, useRef, useState } from "react";
import { WHY_EXAMPLES, WHY_SAFETY } from "./data";
import "./why.css";

const LEVEL_WORD = { low: "lower than usual", usual: "about usual", high: "higher than usual" } as const;

type Example = (typeof WHY_EXAMPLES)[number];
type Ask = "before" | "gap" | "step";

/**
 * Nothing is hidden unless the script is here, motion is welcome and the card has not been reached yet, so the still page is the
 * whole card. A story that pins its chapters marks the chapter with data-why-trigger, because a pinned card is always "on screen".
 */
function useAssembly() {
  const ref = useRef<HTMLDivElement>(null);
  const [make, setMake] = useState<"wait" | "go" | undefined>(undefined);
  useEffect(() => {
    const card = ref.current;
    if (!card || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const pinned = card.closest("[data-why-trigger]");
    const target = pinned ?? card;
    if (target.getBoundingClientRect().top < window.innerHeight * 0.3) return;
    setMake("wait");
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setMake("go");
        seen.disconnect();
      },
      { rootMargin: pinned ? "0px 0px -70% 0px" : "0px 0px -30% 0px" },
    );
    seen.observe(target);
    return () => seen.disconnect();
  }, []);
  return [ref, make] as const;
}

/** The logs behind one sentence, laid over the answer so the card keeps its height. */
function Receipt({ example, ask, onClose }: { example: Example; ask: Ask; onClose: () => void }) {
  const { receipt } = example;
  const [picked, setPicked] = useState(receipt.days.length - 1);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus({ preventScroll: true }), []);
  return (
    <div className="lp-receipt" role="region" aria-label="The logs behind this sentence" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <p className="lp-receipt-what">{ask === "before" ? receipt.what : ask === "gap" ? "What is missing" : "Why this step"}</p>
      {ask === "before" ? (
        <>
          <div className="lp-receipt-days">
            {receipt.days.map((d, i) => (
              <button key={d.when} type="button" data-yes={d.yes ? "" : undefined} aria-pressed={i === picked} onClick={() => setPicked(i)}>
                <i aria-hidden="true" />
                {d.when}
                <span className="lp-sr">: {d.yes ? receipt.yes : "it did not"}</span>
              </button>
            ))}
          </div>
          <p className="lp-receipt-log" aria-live="polite">
            {receipt.days[picked].log}
          </p>
          <p className="lp-receipt-key">
            Filled means {receipt.yes}: {receipt.days.filter((d) => d.yes).length} of {receipt.days.length}. Sample data, and not proof of a cause.
          </p>
        </>
      ) : (
        <p className="lp-receipt-log">
          {ask === "gap" ? `${example.gap} Bubbles says so and leaves it empty. It is never filled with a guess and never counted as fine.` : receipt.step}
        </p>
      )}
      <button ref={close} type="button" className="lp-receipt-close" onClick={onClose}>
        Back to the answer
      </button>
    </div>
  );
}

export function WhyCard() {
  const [key, setKey] = useState<string>(WHY_EXAMPLES[0].key);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [card, make] = useAssembly();
  const opener = useRef<HTMLButtonElement | null>(null);
  const day = WHY_EXAMPLES.find((e) => e.key === key) ?? WHY_EXAMPLES[0];
  const open = (which: Ask, from: HTMLButtonElement) => {
    opener.current = from;
    setAsk(which);
  };
  const close = () => {
    setAsk(null);
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
  };
  return (
    <div ref={card} className="lp-card lp-why" data-make={make}>
      <div className="lp-why-head">
        <p className="lp-eyebrow">Why today? · sample data</p>
        <div className="lp-chips" role="group" aria-label="Choose a sample day">
          {WHY_EXAMPLES.map((e) => (
            <button
              key={e.key}
              type="button"
              className="lp-chip"
              aria-pressed={e.key === day.key}
              onClick={() => {
                setKey(e.key);
                setAsk(null);
              }}
            >
              {e.ask}
            </button>
          ))}
        </div>
      </div>
      {/* Every answer is laid in the same grid cell, so the card keeps one height and nothing below it moves. */}
      <div className="lp-why-stack" aria-live="polite" data-asked={ask ? "" : undefined}>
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
              <button type="button" className="lp-proof" onClick={(ev) => open("before", ev.currentTarget)}>
                {e.before}
              </button>
            </p>
            <p className="lp-gapline">
              <button type="button" className="lp-proof" onClick={(ev) => open("gap", ev.currentTarget)}>
                {e.gap}
              </button>
            </p>
            <p className="lp-step">
              <span>One thing to try</span>
              <button type="button" className="lp-proof" onClick={(ev) => open("step", ev.currentTarget)}>
                {e.step}
              </button>
            </p>
          </div>
        ))}
        {ask && <Receipt key={`${day.key}-${ask}`} example={day} ask={ask} onClose={close} />}
      </div>
      <p className="lp-hint">Tap a sentence to see the logs behind it.</p>
      <p className="lp-safety">{WHY_SAFETY}</p>
    </div>
  );
}
