// Caring for a parent (/family): the shapes the server sends, small readers that never trust them, and the pure helpers the screen uses.
// The rules (consent, thresholds, urgent wording) live on the server; nothing here decides whether a reading is urgent.

import { readPurpose, type ConsentPurpose } from "./consents";
import type { ChartPoint } from "./scan-chart";

export type ReadingType = "bp" | "sugar" | "weight" | "pulse";
export const READING_TYPES: readonly ReadingType[] = ["bp", "sugar", "weight", "pulse"];
export const READING_LABEL: Record<ReadingType, string> = { bp: "Blood pressure", sugar: "Blood sugar", weight: "Weight", pulse: "Pulse" };

export type Attention = { level: "urgent" | "soon"; title: string; action: string; reason: string | null; lines: string[]; what?: string; date?: string; time?: string | null };
type Option = { id: string; label: string };
export type Options = {
  maxPeople: number;
  ageBands: string[];
  sexes: Option[];
  conditions: Option[];
  symptoms: (Option & { urgent: boolean })[];
  sugarWhen: string[];
  skipReasons: string[];
  summaryDays: number[];
};
export type PersonCard = { id: string; name: string; ageBand: string; sex: string; sexLabel: string; conditions: Option[]; note: string | null };
export type Reading = { id: string; type: ReadingType; date: string; time: string; text: string; level: "urgent" | "soon" | null; attention?: Attention | null };
type DoseItem = { scheduleId: string; name: string; doseLabel: string | null; time: string; status: string };
type Medicine = { id: string; name: string; doseLabel: string | null; describe: string; kind: string };
type SymptomEntry = { id: string; date: string; time: string; label: string; note: string | null };
type VisitEntry = { id: string; date: string; who: string | null; note: string | null };
type Question = { id: string; text: string };
export type PersonView = {
  person: PersonCard;
  attention: Attention[];
  latest: Record<ReadingType, Reading | null>;
  recent: Reading[];
  symptoms: SymptomEntry[];
  visits: VisitEntry[];
  questions: Question[];
  medicines: Medicine[];
  doses: DoseItem[];
  asNeeded: { scheduleId: string; name: string; doseLabel: string | null; takenToday: number }[];
};
export type Overview = { consent: ConsentPurpose | null; people: PersonCard[]; keptPeople: number; options: Options };
export type Safety = { kind: string; message?: string; action?: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function readAttention(raw: unknown): Attention | null {
  const r = obj(raw);
  if ((r.level !== "urgent" && r.level !== "soon") || !str(r.action)) return null;
  return { level: r.level, title: str(r.title), action: str(r.action), reason: strOrNull(r.reason), lines: arr(r.lines).map(str).filter(Boolean),
    what: strOrNull(r.what) ?? undefined, date: strOrNull(r.date) ?? undefined, time: strOrNull(r.time) };
}

function readPerson(raw: unknown): PersonCard | null {
  const r = obj(raw);
  if (!str(r.id) || !str(r.name)) return null;
  return { id: str(r.id), name: str(r.name), ageBand: str(r.age_band), sex: str(r.sex), sexLabel: str(r.sex_label),
    conditions: arr(r.conditions).map((c) => ({ id: str(obj(c).id), label: str(obj(c).label) })).filter((c) => c.id), note: strOrNull(r.note) };
}

const readOptions = (raw: unknown): Options => {
  const r = obj(raw);
  const list = (v: unknown): Option[] => arr(v).map((o) => ({ id: str(obj(o).id), label: str(obj(o).label) })).filter((o) => o.id);
  return {
    maxPeople: typeof r.max_people === "number" ? r.max_people : 2,
    ageBands: arr(r.age_bands).map(str).filter(Boolean),
    sexes: list(r.sexes),
    conditions: list(r.conditions),
    symptoms: arr(r.symptoms).map((o) => ({ id: str(obj(o).id), label: str(obj(o).label), urgent: obj(o).urgent === true })).filter((o) => o.id),
    sugarWhen: arr(r.sugar_when).map(str),
    skipReasons: arr(r.skip_reasons).map(str),
    summaryDays: arr(r.summary_days).filter((n): n is number => typeof n === "number"),
  };
};

export function readOverview(raw: unknown): Overview | null {
  const r = obj(raw);
  if (r.status !== "success") return null;
  const consent = readPurpose(r.consent);
  return { consent, people: arr(r.people).map(readPerson).filter((p): p is PersonCard => p !== null), keptPeople: typeof r.kept_people === "number" ? r.kept_people : 0, options: readOptions(r.options) };
}

function readReading(raw: unknown): Reading | null {
  const r = obj(raw);
  const type = READING_TYPES.find((t) => t === r.type);
  if (!type || !str(r.date)) return null;
  const level = r.level === "urgent" || r.level === "soon" ? r.level : null;
  return { id: str(r.id), type, date: str(r.date), time: str(r.time), text: str(r.text), level, attention: readAttention(r.attention) };
}

export function readView(raw: unknown): PersonView | null {
  const r = obj(raw);
  const person = readPerson(r.person);
  if (r.status !== "success" || !person) return null;
  const latest = Object.fromEntries(READING_TYPES.map((t) => [t, readReading({ ...obj(obj(r.latest)[t]) })])) as Record<ReadingType, Reading | null>;
  const today = obj(r.today);
  return {
    person,
    attention: arr(r.attention).map(readAttention).filter((a): a is Attention => a !== null),
    latest,
    recent: arr(r.recent_readings).map(readReading).filter((x): x is Reading => x !== null),
    symptoms: arr(r.recent_symptoms).map((s) => ({ id: str(obj(s).id), date: str(obj(s).date), time: str(obj(s).time), label: str(obj(s).label), note: strOrNull(obj(s).note) })),
    visits: arr(r.visits).map((v) => ({ id: str(obj(v).id), date: str(obj(v).date), who: strOrNull(obj(v).with), note: strOrNull(obj(v).note) })),
    questions: arr(r.questions).map((q) => ({ id: str(obj(q).id), text: str(obj(q).text) })).filter((q) => q.id),
    medicines: arr(r.medicines).map((m) => ({ id: str(obj(m).id), name: str(obj(m).name), doseLabel: strOrNull(obj(m).dose_label), describe: str(obj(m).describe), kind: str(obj(m).kind) })),
    doses: arr(today.items).map((i) => ({ scheduleId: str(obj(i).schedule_id), name: str(obj(i).name), doseLabel: strOrNull(obj(i).dose_label), time: str(obj(i).time), status: str(obj(i).status) })),
    asNeeded: arr(today.as_needed).map((i) => ({ scheduleId: str(obj(i).schedule_id), name: str(obj(i).name), doseLabel: strOrNull(obj(i).dose_label), takenToday: Number(obj(i).taken_today) || 0 })),
  };
}

/** The result of a save: saved (with the new view and a card when the reading needs one), or not saved because of the safety check, or a plain problem. */
export type SaveResult = { kind: "saved"; view: PersonView | null; attention: Attention | null } | { kind: "safety"; safety: Safety } | { kind: "problem"; message: string };

export async function readSave(res: Response): Promise<SaveResult> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* a body that is not JSON is a plain problem below */
  }
  const r = obj(body);
  if (res.ok && r.status === "not_saved") return { kind: "safety", safety: { kind: str(obj(r.safety).kind), message: strOrNull(obj(r.safety).message) ?? undefined, action: strOrNull(obj(r.safety).action) ?? undefined } };
  if (res.ok) return { kind: "saved", view: readView(body), attention: readAttention(r.attention) };
  const detail = r.detail;
  return { kind: "problem", message: typeof detail === "string" && detail ? detail : "That did not save. Nothing changed. Please try again." };
}

// ---- forms ------------------------------------------------------------------------------------------------------------------------------

export type ReadingForm = { type: ReadingType; systolic: string; diastolic: string; value: string; unit: "mg/dL" | "mmol/L"; when: string; kg: string; bpm: string; date: string; time: string };

export function blankReading(today: string): ReadingForm {
  return { type: "bp", systolic: "", diastolic: "", value: "", unit: "mg/dL", when: "random", kg: "", bpm: "", date: today, time: "" };
}

const num = (s: string): number | null => {
  const n = Number(s.trim().replace(",", "."));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** What to tell a person before the request is sent. null means the form is complete enough to send; the server checks the ranges. */
export function readingProblem(f: ReadingForm): string | null {
  if (f.type === "bp") {
    const s = num(f.systolic);
    const d = num(f.diastolic);
    if (s === null || d === null) return "Enter both numbers from the blood pressure monitor.";
    if (d >= s) return "The top number should be higher than the bottom number.";
  }
  if (f.type === "sugar" && num(f.value) === null) return "Enter the blood sugar number.";
  if (f.type === "weight" && num(f.kg) === null) return "Enter the weight in kilograms.";
  if (f.type === "pulse" && num(f.bpm) === null) return "Enter the pulse in beats per minute.";
  return null;
}

export function readingBody(f: ReadingForm): Record<string, unknown> {
  const when: Record<string, unknown> = { type: f.type, date: f.date || undefined, time: f.time || undefined };
  if (f.type === "bp") return { ...when, systolic: num(f.systolic), diastolic: num(f.diastolic) };
  if (f.type === "sugar") return { ...when, value: num(f.value), unit: f.unit, when: f.when };
  if (f.type === "weight") return { ...when, kg: num(f.kg) };
  return { ...when, bpm: num(f.bpm) };
}

/** The last 30 days, one point per day (the day's last reading of the series), a missing day stays a gap. */
export function seriesFor(type: ReadingType, readings: Reading[], today: string, days = 30): ChartPoint[] {
  const key = (r: Reading): number | null => {
    const m = type === "bp" ? /(\d+)\/\d+/.exec(r.text) : type === "sugar" ? /(\d+) mg/.exec(r.text) : type === "weight" ? /Weight ([\d.]+)/.exec(r.text) : /Pulse (\d+)/.exec(r.text);
    return m ? Number(m[1]) : null;
  };
  const byDay = new Map<string, number>();
  for (const r of [...readings].filter((x) => x.type === type).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))) {
    const v = key(r);
    if (v !== null) byDay.set(r.date, v);
  }
  const start = new Date(`${today}T12:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() - (days - 1 - i));
    const iso = d.toISOString().slice(0, 10);
    return { label: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`, value: byDay.get(iso) ?? null };
  });
}

export const SERIES_UNIT: Record<ReadingType, string> = { bp: "mmHg (top number)", sugar: "mg/dL", weight: "kg", pulse: "per minute" };

/** "08:00" -> "8:00 am". */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-08" -> "8 Dec". */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return m >= 1 && m <= 12 && d ? `${d} ${MONTHS[m - 1]}` : iso;
}

export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const summaryPath = (personId: string, days: number) => `/family/summary?person=${encodeURIComponent(personId)}&days=${days}`;

// ---- the doctor summary --------------------------------------------------------------------------------------------------------------

type SummarySection = { type: ReadingType; label: string; count: number; gap: string | null; trend: string[]; flagged: { date: string; text: string; level: string }[]; latest: string | null; readings: { date: string; time: string; text: string }[] };
export type Summary = {
  person: PersonCard;
  windowDays: number;
  from: string;
  to: string;
  readings: SummarySection[];
  medicines: { name: string; doseLabel: string | null; schedule: string; given: number; skipped: number; notRecorded: number; skipReasons: Record<string, number> }[];
  medicinesNote: string;
  symptoms: { label: string; times: number; first: string; last: string }[];
  visits: { date: string; who: string | null; note: string | null }[];
  questions: Question[];
  note: string;
};

export function readSummary(raw: unknown): Summary | null {
  const r = obj(raw);
  const person = readPerson(r.person);
  if (r.status !== "success" || !person) return null;
  return {
    person, windowDays: Number(r.window_days) || 30, from: str(r.from), to: str(r.to), note: str(r.note), medicinesNote: str(r.medicines_note),
    readings: arr(r.readings).flatMap((s) => {
      const o = obj(s);
      const type = READING_TYPES.find((t) => t === o.type);
      if (!type) return [];
      return [{ type, label: str(o.label), count: Number(o.count) || 0, gap: strOrNull(o.gap), trend: arr(o.trend).map(str), latest: strOrNull(obj(o.latest).text),
        flagged: arr(o.flagged).map((f) => ({ date: str(obj(f).date), text: str(obj(f).text), level: str(obj(f).level) })),
        readings: arr(o.readings).map((x) => ({ date: str(obj(x).date), time: str(obj(x).time), text: str(obj(x).text) })) }];
    }),
    medicines: arr(r.medicines).map((m) => ({ name: str(obj(m).name), doseLabel: strOrNull(obj(m).dose_label), schedule: str(obj(m).schedule), given: Number(obj(m).given) || 0,
      skipped: Number(obj(m).skipped) || 0, notRecorded: Number(obj(m).not_recorded) || 0, skipReasons: Object.fromEntries(Object.entries(obj(obj(m).skip_reasons)).map(([k, v]) => [k, Number(v) || 0])) })),
    symptoms: arr(r.symptoms).map((s) => ({ label: str(obj(s).label), times: Number(obj(s).times) || 0, first: str(obj(s).first), last: str(obj(s).last) })),
    visits: arr(r.visits).map((v) => ({ date: str(obj(v).date), who: strOrNull(obj(v).with), note: strOrNull(obj(v).note) })),
    questions: arr(r.questions).map((q) => ({ id: str(obj(q).id), text: str(obj(q).text) })),
  };
}

/** The safety answer is a few lines of plain markdown from the server ("### " headings, "- " bullets). Shown as text, never as HTML. */
export type SafetyLine = { kind: "h" | "p" | "li"; text: string };
export function safetyLines(message: string | undefined): SafetyLine[] {
  return (message ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    if (l.startsWith("### ")) return { kind: "h" as const, text: l.slice(4) };
    if (l.startsWith("- ")) return { kind: "li" as const, text: l.slice(2) };
    return { kind: "p" as const, text: l.replace(/\*\*/g, "") };
  });
}

/** "Blood pressure 128/82 mmHg" -> the number part and its unit, so a screen can show the value large and the unit small. */
export function splitReading(text: string): { value: string; unit: string } {
  const body = text.replace(/^(Blood pressure|Blood sugar|Weight|Pulse) /, "");
  const i = body.indexOf(" ");
  return i === -1 ? { value: body, unit: "" } : { value: body.slice(0, i), unit: body.slice(i + 1) };
}

/** The reference the server uses to remove one saved entry: its day and its id. */
export function entryRef(e: { date: string; id: string }): string {
  return `${e.date}_${e.id}`;
}
