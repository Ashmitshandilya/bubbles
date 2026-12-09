// Pure reading of GET /today (the one call Today makes) and the bubble row built from it. No React: unit-tested in bundle.test.ts.
// A part the server could not read is null there; here it becomes `undefined`, so the page shows a gap or a retry, never a guess.
import { readNudges, type Nudge } from "../../lib/nutrients";
import { eveningRow } from "../../lib/calm-session";
import { readInbox, type Inbox } from "./inbox";
import { readShortcuts, type Shortcut } from "./shortcuts";
import { readTracker, SIGNAL_META } from "./today";
import type { IntelligenceBrief, LivingMapData, ProfileData, SignalSlug, TrackerEntry, TrackerResponse, WeeklyInsights } from "./types";

export const TODAY_PATH = "/today?days=14";

interface TodayLede { kind: string; text: string }

export interface TodayBundle {
  lede?: TodayLede;
  checked?: string;
  /** The maintenance notice chosen in the admin console (fixed wording), shown at the top of Today. */
  notice?: string;
  trackers: Partial<Record<SignalSlug, TrackerResponse>>;
  visits?: TrackerEntry[];
  brief?: IntelligenceBrief;
  weekly?: WeeklyInsights;
  livingMap?: LivingMapData;
  nudges: Nudge[];
  profile?: ProfileData;
  orbit?: { question?: { text?: string; answered?: boolean } };
  inbox?: Inbox;
  shortcuts: Shortcut[];
  /** The evening wind-down row: present only in the evening and only when a bedtime is known. */
  calm?: { label: string; value: string; href: string };
}

const object = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

export function readBundle(raw: unknown): TodayBundle {
  const body = object(raw) ?? {};
  const trackers: TodayBundle["trackers"] = {};
  const sent = object(body.trackers) ?? {};
  for (const slug of Object.keys(SIGNAL_META) as SignalSlug[]) if (object(sent[slug])) trackers[slug] = readTracker(sent[slug]);
  const lede = object(body.lede);
  const profile = object(body.profile);
  return {
    lede: typeof lede?.text === "string" && lede.text ? { kind: String(lede.kind ?? "warm"), text: lede.text } : undefined,
    checked: typeof (object(body.learned)?.checked) === "string" ? String(object(body.learned)?.checked) : undefined,
    notice: typeof object(body.notice)?.text === "string" ? String(object(body.notice)?.text) : undefined,
    trackers,
    visits: object(body.visits) ? readTracker(body.visits).entries : undefined,
    brief: object(body.brief) as IntelligenceBrief | undefined,
    weekly: object(body.weekly) as WeeklyInsights | undefined,
    livingMap: object(body.living_map) as LivingMapData | undefined,
    nudges: readNudges(body.nudges),
    profile: (object(profile?.profile) ?? profile) as ProfileData | undefined,
    orbit: object(body.orbit) as TodayBundle["orbit"],
    inbox: readInbox(body.inbox),
    shortcuts: readShortcuts(body.shortcuts),
    calm: eveningRow(body.calm) ?? undefined,
  };
}
