"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { HelpNowButton, HelpNowSheet } from "../../components/HelpNow";
import { useAuth } from "../../components/Providers";
import { useBubblesQuery } from "../../components/hub/HubKit";
import { ScanButton, ScanLink } from "../../components/scan/Controls";
import { ScanHeader } from "../../components/scan/Layout";
import { ScanRoot } from "../../components/scan/Root";
import { isSupabaseConfigured } from "../../lib/supabase";
import { ListView, Story, useCalm } from "./Story";
import { readWrapped, type Wrapped } from "./story";
import { markWrappedSeen } from "./window";
import "./wrapped.css";

const MONTHS = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function longDay(iso: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2])]}` : "15 December";
}

function State({ title, lede, children }: { title: string; lede: string; children?: React.ReactNode }) {
  return (
    <div className="wr-shell">
      <div className="wr-state">
        <ScanHeader eyebrow="Bubbles Wrapped" title={title} lede={lede} neon />
        <div className="wr-actions">{children}<ScanLink href="/dashboard" variant="secondary">Back to Today</ScanLink><HelpNowButton /></div>
      </div>
    </div>
  );
}

function Body({ wrapped }: { wrapped: Wrapped }) {
  const router = useRouter();
  const calm = useCalm();
  const saveData = typeof navigator !== "undefined" && Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  const gentle = !calm || saveData;   // reduced motion, Pause motion or Save-Data: the list first
  const [asked, setAsked] = useState<"story" | "list" | null>(null);
  const view = asked ?? (gentle ? "list" : "story");
  const close = useMemo(() => () => (window.history.length > 1 ? router.back() : router.push("/dashboard")), [router]);

  useEffect(() => {
    try {
      markWrappedSeen(window.localStorage, wrapped.year);
    } catch {
      // blocked storage: the Today line simply stays
    }
  }, [wrapped.year]);

  return view === "list" ? (
    <ListView wrapped={wrapped} canStory onStory={() => setAsked("story")} onClose={close} />
  ) : (
    <Story wrapped={wrapped} onList={() => setAsked("list")} onClose={close} />
  );
}

export function WrappedClient() {
  const router = useRouter();
  const { loading: authLoading, session } = useAuth();
  const [query, reload] = useBubblesQuery<unknown>("/me/wrapped");
  useEffect(() => {
    if (isSupabaseConfigured && !authLoading && !session) router.replace("/login");
  }, [authLoading, session, router]);

  const wrapped = query.status === "ready" ? readWrapped(query.data) : null;
  let content;
  if (!isSupabaseConfigured) {
    content = <State title="Bubbles isn't set up yet" lede="Add the Supabase settings to frontend/.env.local, then restart the app." />;
  } else if (query.status === "loading" || authLoading) {
    content = <State title="Putting your year together" lede="One moment." />;
  } else if (query.status === "error" || !wrapped) {
    content = (
      <State title="Wrapped did not load" lede="Nothing is lost. Check your connection and try again.">
        <ScanButton onClick={reload}>Try again</ScanButton>
      </State>
    );
  } else if (wrapped.state === "closed") {
    content = <State title={`Wrapped opens on ${longDay(wrapped.opensOn)}`} lede="Your look back at the year shows up here from then until the end of January." />;
  } else if (wrapped.state === "hold") {
    content = <State title="Your Wrapped can wait" lede="It stays open until the end of January, so there is no hurry. Whenever you want it, it will be here." />;
  } else if (wrapped.state === "thin") {
    content = <State title="Not enough days yet" lede="Wrapped needs a couple of weeks with Bubbles to say anything true. Come back after a few more days: it stays open until the end of January." />;
  } else if (wrapped.state === "unavailable") {
    content = (
      <State title="Wrapped could not be put together" lede="Part of your year could not be read just now, and Bubbles would rather show nothing than a number that is too small. Nothing is lost.">
        <ScanButton onClick={reload}>Try again</ScanButton>
      </State>
    );
  } else {
    content = <Body wrapped={wrapped} />;
  }
  // Help now is one tap from every Wrapped screen too, like the app bar everywhere else.
  return <ScanRoot className="wr-page">{content}<HelpNowSheet /></ScanRoot>;
}
