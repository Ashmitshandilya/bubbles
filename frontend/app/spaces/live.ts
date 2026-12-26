// One true line per room, from what the person logged. No data, no line: the room then says what it is for.

import { formatWhen } from "../lib/dates";
import type { TodayBundle } from "../dashboard/dashboard/bundle";
import { daysAgo, summarizeCycle, upcomingVisits } from "../dashboard/dashboard/today";
import type { TrackerEntry } from "../dashboard/dashboard/types";

const latest = (entries: TrackerEntry[] | undefined, now: Date) =>
  entries?.filter((e) => daysAgo(e.date, now) >= 0).sort((a, b) => daysAgo(a.date, now) - daysAgo(b.date, now))[0];

const ago = (days: number) => (days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);

export function liveLines(bundle: TodayBundle, now: Date): Record<string, string> {
  const lines: Record<string, string> = {};
  const cycle = bundle.trackers.cycle ? summarizeCycle(bundle.trackers.cycle, now) : null;
  if (cycle?.day) lines.cycle = `Day ${cycle.day} since your last period started.`;
  const visit = upcomingVisits(bundle.visits ?? [], now)[0];
  if (visit) lines.care = `Next visit ${formatWhen(visit.date)}.`;
  const mood = latest(bundle.trackers.mood?.entries, now);
  if (mood) lines.mind = `Mood last logged ${ago(daysAgo(mood.date, now))}.`;
  const move = latest(bundle.trackers.activity?.entries, now);
  if (move) lines.fitness = `Movement last logged ${ago(daysAgo(move.date, now))}.`;
  return lines;
}
