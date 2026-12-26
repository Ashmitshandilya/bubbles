"use client";

// The week on Days: the recap, the weekly patterns and the body clock. These stood in folds on Today until 4.0; they read the same
// bundle Today does, so coming from Today they are already here.

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useExperience } from "../../components/Providers";
import { useBubblesQuery } from "../../components/hub/HubKit";
import { Fold } from "../../components/tracking/kit";
import { TODAY_PATH, readBundle } from "../dashboard/dashboard/bundle";
import { buildPatterns } from "../dashboard/dashboard/today";
import { buildWeekRecap } from "./recap";
import { WeekRecapCard } from "./WeekRecapCard";
import { Patterns } from "./WeeklyPatterns";

const BodyClockView = dynamic(() => import("../../components/body-clock/BodyClock").then((m) => m.BodyClockView), { ssr: false });

export function ThisWeek() {
  const [query, reload] = useBubblesQuery<unknown>(TODAY_PATH);
  const { experience } = useExperience();
  const [clock, setClock] = useState(false);
  const bundle = query.status === "ready" ? readBundle(query.data) : null;
  const weekly = bundle?.weekly;
  const state = query.status !== "ready" ? query.status : weekly ? "ready" : "error";
  const patterns = buildPatterns(weekly?.insights ?? [], bundle?.brief?.state?.correlations?.items ?? []);
  return (
    <div className="flex flex-col gap-4">
      <WeekRecapCard state={state} recap={weekly ? buildWeekRecap(weekly) : null} onRetry={reload} />
      <div className="app-card flex flex-col !py-1">
        <Fold title="Patterns this month" hint={patterns.length ? String(patterns.length) : undefined}>
          <Patterns state={query.status === "loading" ? "loading" : !weekly && !bundle?.brief ? "error" : "ready"} items={patterns}
            note={bundle && !weekly && bundle.brief ? "Weekly insights couldn't load right now." : undefined} onRetry={reload} />
        </Fold>
        <Fold title="Your body clock" onOpen={() => setClock(true)}>
          {clock && <BodyClockView bare />}
        </Fold>
        {experience?.bodyMap.visible !== false && (
          <Link href="/body" className="flex min-h-[56px] items-center justify-between py-3 font-display text-lg font-semibold text-ink no-underline">Your body map <span aria-hidden="true">›</span></Link>
        )}
      </div>
    </div>
  );
}
