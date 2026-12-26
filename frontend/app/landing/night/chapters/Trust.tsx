"use client";

// Chapter 9: four promises as stacked cards. Each card settles back a little as the next one slides over it (scroll-linked scale and shade).
import { motion, useMotionValue, useScroll, useTransform, type MotionValue } from "motion/react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { TRUST } from "../data";
import { useMotionMode } from "./hooks";

const ART: ReactNode[] = [
  <svg key="a" viewBox="0 0 300 220" aria-hidden="true"><circle cx="150" cy="110" r="80" fill="none" stroke="var(--scan-line-strong)" /><circle cx="150" cy="110" r="50" fill="none" stroke="var(--scan-accent)" strokeDasharray="4 6" /><path d="M110 110h80M150 70v80" stroke="var(--scan-accent)" strokeWidth="2" /><circle cx="150" cy="110" r="6" fill="var(--scan-pink)" /></svg>,
  <svg key="b" viewBox="0 0 300 220" aria-hidden="true"><path d="M20 150 L70 110 L110 128" fill="none" stroke="var(--scan-accent)" strokeWidth="3" /><path d="M110 128 L190 100" fill="none" stroke="var(--scan-gap)" strokeWidth="2" strokeDasharray="4 7" /><path d="M190 100 L240 72 L280 90" fill="none" stroke="var(--scan-accent)" strokeWidth="3" /><circle cx="150" cy="114" r="12" fill="none" stroke="var(--scan-pink)" strokeDasharray="3 4" /></svg>,
  <svg key="c" viewBox="0 0 300 220" aria-hidden="true"><rect x="95" y="95" width="110" height="90" rx="16" fill="none" stroke="var(--scan-accent)" strokeWidth="2" /><path d="M120 95V70a30 30 0 0 1 60 0v25" fill="none" stroke="var(--scan-accent)" strokeWidth="2" /><circle cx="150" cy="138" r="9" fill="var(--scan-pink)" /></svg>,
  <svg key="d" viewBox="0 0 300 220" aria-hidden="true"><path d="M20 110h70l15-40 22 80 18-60 12 20h123" fill="none" stroke="var(--scan-accent)" strokeWidth="2.5" /><circle cx="127" cy="150" r="5" fill="var(--scan-pink)" /></svg>,
];

function Card({ i, cover, refEl }: { i: number; cover: MotionValue<number> | null; refEl: React.RefObject<HTMLElement | null> }) {
  const mode = useMotionMode();
  const idle = useMotionValue(0);
  const q = cover ?? idle;
  const scale = useTransform(q, (v) => (mode ? 1 - v * 0.06 : 1));
  const shade = useTransform(q, (v) => (mode ? v * 0.55 : 0));
  return (
    <motion.article ref={refEl} className="ld-card" style={{ ["--i" as string]: i, scale } as never}>
      <div>
        <h3 className="ld-disp">{TRUST[i].title}</h3>
        <p>{TRUST[i].body}</p>
      </div>
      {ART[i]}
      <motion.div className="ld-shade" style={{ opacity: shade }} aria-hidden="true" />
    </motion.article>
  );
}

const ENTER = ["start end", "start 30%"] as const;

export function Trust() {
  // card i settles back as card i + 1 comes up over it
  const r0 = useRef<HTMLElement>(null);
  const r1 = useRef<HTMLElement>(null);
  const r2 = useRef<HTMLElement>(null);
  const r3 = useRef<HTMLElement>(null);
  const refs = [r0, r1, r2, r3];
  const e1 = useScroll({ target: r1, offset: [...ENTER] }).scrollYProgress;
  const e2 = useScroll({ target: r2, offset: [...ENTER] }).scrollYProgress;
  const e3 = useScroll({ target: r3, offset: [...ENTER] }).scrollYProgress;
  const covers = [e1, e2, e3, null];
  return (
    <section id="trust" data-ch="trust" data-beat="trust" data-pose="0,0,7,0,1" data-pose-m="0,0,9,0,1" className="ld-ch ld-trust ld-gut" aria-labelledby="ld-h-trust">
      <p className="ld-kick ld-mono">Promises</p>
      <h2 id="ld-h-trust" className="ld-disp">Calm, careful and yours.</h2>
      <p className="ld-sub">
        Read the full <Link href="/safety">privacy and safety page</Link>.
      </p>
      <div className="ld-cards">
        {TRUST.map((t, i) => (
          <Card key={t.title} i={i} cover={covers[i]} refEl={refs[i]} />
        ))}
      </div>
    </section>
  );
}
