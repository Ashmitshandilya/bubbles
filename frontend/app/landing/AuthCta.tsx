"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isSupabaseConfigured, supabase } from "../../lib/supabase";
import { warmApi } from "../../lib/warm-api";

/**
 * Auth-aware call to action. Renders the signed-out version on the server and on first paint (no hydration mismatch), then switches to
 * "Open my Bubbles" when a session exists.
 */
export function AuthCta({ variant, kit = "lp", how = "#how" }: { variant: "nav" | "hero" | "final"; /** the class prefix of the page it stands on */ kit?: "lp" | "ld" | "cw"; /** where the hero's second button goes */ how?: string }) {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    warmApi(); // start waking a sleeping API before sign-in
    if (!isSupabaseConfigured) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSignedIn(Boolean(data.session));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const size = variant === "nav" ? `${kit}-btn--sm` : "";
  if (signedIn) {
    return (
      <div className={`${kit}-ctas ${kit}-ctas--${variant}`}>
        <Link href="/dashboard" className={`${kit}-btn ${kit}-btn--hot ${size}`}>
          Open my Bubbles
          <Arrow />
        </Link>
      </div>
    );
  }
  return (
    <div className={`${kit}-ctas ${kit}-ctas--${variant}`}>
      {variant === "nav" && (
        <Link href="/login" className={`${kit}-btn ${kit}-btn--line ${kit}-btn--sm`}>
          Sign in
        </Link>
      )}
      <Link href="/login?mode=signup" className={`${kit}-btn ${kit}-btn--hot ${size}`}>
        {variant === "nav" ? "Start" : "Start with Bubbles"}
        {variant !== "nav" && <Arrow />}
      </Link>
      {variant === "hero" && (
        <a href={how} className={`${kit}-btn ${kit}-btn--line`}>
          {kit === "ld" ? "See how it reads you" : "See how it connects"}
        </a>
      )}
      {variant === "final" && (
        <Link href="/android" className={`${kit}-btn ${kit}-btn--line`}>
          Get the Android app
        </Link>
      )}
    </div>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
