// Private challenges with friends (/challenges): the shapes the server sends, small readers that never trust them, and the pure helpers
// the screen uses. The rules (consent, the one-week window, the done / not yet only sharing, leaving) live on the server.

export type ChallengeMarkState = "done" | "not_yet";
type ChallengeMember = { name: string; isYou: boolean; marks: Record<string, ChallengeMarkState> };
export type Challenge = {
  id: string;
  name: string;
  goal: string;
  goalLabel: string;
  start: string;
  days: string[];
  role: "host" | "member";
  members: ChallengeMember[];
  inviteOpen: boolean;
  kindLine: string;
  endsOn: string;
};
export type ChallengeOverview = {
  consent: { granted: boolean; textHash: string };
  goals: { id: string; label: string }[];
  challenges: Challenge[];
  maxPeople: number;
  days: number;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isMark = (v: unknown): v is ChallengeMarkState => v === "done" || v === "not_yet";

function readMember(raw: unknown): ChallengeMember | null {
  const r = obj(raw);
  if (!str(r.name)) return null;
  const marks: Record<string, ChallengeMarkState> = {};
  for (const [day, state] of Object.entries(obj(r.marks))) if (isMark(state)) marks[day] = state;
  return { name: str(r.name), isYou: r.is_you === true, marks };
}

function readChallenge(raw: unknown): Challenge | null {
  const r = obj(raw);
  const days = arr(r.days).map(str).filter(Boolean);
  if (!str(r.id) || !str(r.name) || days.length === 0) return null;
  return {
    id: str(r.id), name: str(r.name), goal: str(r.goal), goalLabel: str(r.goal_label), start: str(r.start), days,
    role: r.role === "host" ? "host" : "member",
    members: arr(r.members).map(readMember).filter((m): m is ChallengeMember => m !== null),
    inviteOpen: r.invite_open === true, kindLine: str(r.kind_line), endsOn: str(r.ends_on),
  };
}

export function readOverview(raw: unknown): ChallengeOverview | null {
  const r = obj(raw);
  const consent = obj(r.consent);
  if (typeof consent.granted !== "boolean") return null;
  return {
    consent: { granted: consent.granted, textHash: str(consent.text_hash) },
    goals: arr(r.goals).map((g) => ({ id: str(obj(g).id), label: str(obj(g).label) })).filter((g) => g.id && g.label),
    challenges: arr(r.challenges).map(readChallenge).filter((c): c is Challenge => c !== null),
    maxPeople: typeof r.max_people === "number" ? r.max_people : 5,
    days: typeof r.days === "number" ? r.days : 7,
  };
}

/** The body for PUT /consents/challenges: a yes must quote the wording shown, so a stale screen cannot agree to new wording. */
export function consentBody(textHash: string, granted: boolean): string {
  return JSON.stringify(granted ? { granted: true, source: "settings", text_hash: textHash } : { granted: false, source: "settings" });
}

/** Today as a YYYY-MM-DD string in the device's own calendar (what the person means by "today"). */
export function localDay(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Days a person may tick: the challenge's week, up to today. Future days are not offered; past days stay open for a catch-up tap. */
export function tickableDays(days: string[], today: string): string[] {
  return days.filter((d) => d <= today);
}

/** How many people in the challenge ticked "done" on a day. Shown as a count, never as a ranking. */
export function doneCount(c: Challenge, day: string): number {
  return c.members.filter((m) => m.marks[day] === "done").length;
}

/** The words for one cell: a plain state, never a red mark for a day not yet ticked. */
export function cellLabel(state: ChallengeMarkState | undefined, day: string): string {
  if (state === "done") return `Done on ${day}`;
  if (state === "not_yet") return `Not yet on ${day}`;
  return `Nothing ticked on ${day}`;
}

export const GOAL_CAPTION = "Each person shares only done or not yet for each day. No numbers, no ranking.";
