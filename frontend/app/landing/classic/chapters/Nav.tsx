"use client";

// The header (it slips away while you read down and comes back when you scroll up) and the chapter rail with the page's progress.
import { useMotionValueEvent, useScroll } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthCta } from "../AuthCta";
import { HeaderControls } from "../Controls";
import { CHAPTERS } from "../data";
import { clamp } from "../scroll";
import { useMotionMode } from "./hooks";

export function Nav() {
  const { scrollY } = useScroll();
  const [hide, setHide] = useState(false);
  const [solid, setSolid] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    if (Math.abs(y - prev) > 2) setHide(y > prev && y > 200);
    setSolid(y > 40);
  });
  return (
    <header className={`ld-nav ld-gut${hide ? " ld-hide" : ""}${solid ? " ld-solid" : ""}`}>
      <Link href="/" className="ld-brand" aria-label="Bubbles home">
        <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="none" stroke="var(--scan-accent)" strokeWidth="1.6" /><circle cx="16" cy="16" r="6.5" fill="var(--scan-accent)" opacity=".85" /><circle cx="23.5" cy="9" r="2.6" fill="var(--scan-pink)" /></svg>
        bubbles
      </Link>
      <nav className="ld-links" aria-label="Sections">
        <a href="#scan">How it reads</a>
        <a href="#features">Features</a>
        <a href="#play">Play</a>
        <a href="#trust">Safety</a>
      </nav>
      <HeaderControls />
      <AuthCta variant="nav" />
    </header>
  );
}

export function Rail() {
  const motion = useMotionMode();
  const [active, setActive] = useState<string>("hero");
  const [pct, setPct] = useState(0);
  const { scrollYProgress } = useScroll();
  useMotionValueEvent(scrollYProgress, "change", (v) => setPct(Math.round(clamp(v) * 100)));
  useEffect(() => {
    const els = CHAPTERS.map((c) => document.getElementById(c.id)).filter((e): e is HTMLElement => Boolean(e));
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)), { rootMargin: "-50% 0px -50% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return (
    <nav className="ld-rail" aria-label="Chapters">
      {CHAPTERS.map((c) => (
        <a key={c.id} href={`#${c.id}`} aria-current={active === c.id ? "true" : undefined} onClick={(e) => {
          e.preventDefault();
          document.getElementById(c.id)?.scrollIntoView({ behavior: motion ? "smooth" : "auto" });
        }}>
          <span>{c.label}</span>
          <i />
        </a>
      ))}
      <p className="ld-pct ld-mono" aria-hidden="true">{String(pct).padStart(2, "0")}%</p>
    </nav>
  );
}
