// Pure helpers for what Heart-to-heart shows about how Bubbles is listening (thread.test.ts): the three chips, the line under a reply, the note Bubbles keeps about a talk,
// and the draft studio's highlights. The server decides all of it (backend talk_plan.py, thread_note.py, soft_start.py); this only reads its answers tolerantly.

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The chip the person picks for a talk. It sticks until they change it, and the server keeps it with the thread. */
export type NeedChip = "listen" | "think" | "say";
export const NEED_CHIPS: ReadonlyArray<{ id: NeedChip; label: string; hint: string }> = [
  { id: "listen", label: "Just listen", hint: "No advice unless you ask." },
  { id: "think", label: "Help me think", hint: "Look at what keeps happening, together." },
  { id: "say", label: "Help me say it", hint: "Find words you can send." },
];

export function readChip(raw: unknown): NeedChip | null {
  return raw === "listen" || raw === "think" || raw === "say" ? raw : null;
}

export interface ReplyPlan {
  need: string;
  stage: "exploring" | "understanding" | "acting";
  chosen: boolean;
  sure: boolean;
}

/** `plan` on a chat reply: what the reply was meant to do (never any words of the talk). */
export function readPlan(raw: unknown): ReplyPlan | null {
  const r = rec(raw);
  if (!r || typeof r.need !== "string") return null;
  const stage = r.stage === "understanding" || r.stage === "acting" ? r.stage : "exploring";
  return { need: r.need, stage, chosen: r.chosen === true, sure: r.sure !== false };
}

const NEED_WORDS: Record<string, string> = {
  vent: "I'm listening first.",
  understand: "We're looking at the pattern together.",
  skill: "We're looking for one small thing to try.",
  draft: "We're finding words you can send.",
  decide: "We're weighing it your way, with no verdict from me.",
};

/** The one quiet line under a Heart-to-heart reply that says how Bubbles read the moment, or "" when there is nothing worth saying. */
export function listeningLine(plan: ReplyPlan | null): string {
  if (!plan) return "";
  const base = NEED_WORDS[plan.need];
  if (!base) return "";
  return plan.chosen || plan.sure ? base : `${base} Tell me if you'd like something else.`;
}

export interface ThreadState {
  note: string;
  paused: boolean;
  edited: boolean;
  needHint: NeedChip | null;
  stage: string | null;
  source: string | null;
}

/** `GET /me/talk/{id}`: the note Bubbles keeps about one talk (names restored for the person), and the chip chosen for it. */
export function readThread(raw: unknown): ThreadState | null {
  const r = rec(raw);
  if (!r || r.status !== "success") return null;
  return { note: str(r.note), paused: r.paused === true, edited: r.edited === true, needHint: readChip(r.need_hint), stage: str(r.stage) || null, source: str(r.source) || null };
}

export interface SoftFlag {
  code: string;
  start: number;
  end: number;
  text: string;
  tip: string;
}
export interface SoftStart {
  tone: "gentle" | "sharp" | "harsh";
  line: string;
  flags: SoftFlag[];
  frame: string;
}

/** `POST /orbit/soft-start`. */
export function readSoftStart(raw: unknown): SoftStart | null {
  const r = rec(raw);
  if (!r || r.status !== "success") return null;
  const tone = r.tone === "sharp" || r.tone === "harsh" ? r.tone : "gentle";
  const flags = (Array.isArray(r.flags) ? r.flags : []).flatMap((f): SoftFlag[] => {
    const o = rec(f);
    return o && typeof o.start === "number" && typeof o.end === "number" && o.end > o.start ? [{ code: str(o.code), start: o.start, end: o.end, text: str(o.text), tip: str(o.tip) }] : [];
  });
  return { tone, line: str(r.line), flags, frame: str(r.frame) };
}

export interface Segment {
  text: string;
  tip?: string;
}

/** The draft cut into plain and flagged pieces, so the screen can underline the flagged ones. Overlaps are dropped, spans are clamped to the text. */
export function segments(text: string, flags: SoftFlag[]): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  for (const f of [...flags].sort((a, b) => a.start - b.start)) {
    const start = Math.max(at, Math.min(f.start, text.length));
    const end = Math.min(f.end, text.length);
    if (end <= start) continue;
    if (start > at) out.push({ text: text.slice(at, start) });
    out.push({ text: text.slice(start, end), tip: f.tip });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
