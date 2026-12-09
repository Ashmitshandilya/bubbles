// Pure reading of the pages Phase I2 adds to Patterns: tests on yourself (GET /me/experiments), weekly reviews and monthly letters (GET /me/reviews),
// and the connections map built from the links the server already sent (GET /wellness/associations). No React: unit-tested in loop.test.ts.
// Anything the server did not send in the expected shape is dropped, so a bad answer shows a gap rather than a broken card.

import { strengthSteps, topic, sentence, caveats, type Association } from "./associations";

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/* ── Tests on yourself ─────────────────────────────────── */

export interface RunningTest {
  id: string;
  title: string;
  design: "ab" | "abab";
  start: string;
  end: string;
  measures: string;
  ask: string;
  /** "A" = a week as usual, "B" = a week with the habit; null outside the test. */
  part: "A" | "B" | null;
  day: number;
  of: number;
  todayAnswer: "did" | "skipped" | null;
}

interface TestResult {
  text: string;
  clear: boolean;
  thin: boolean;
}

export interface PastTest {
  id: string;
  title: string;
  status: "finished" | "stopped";
  start: string;
  end: string;
  result: TestResult | null;
}

export interface TestOption {
  cat: string;
  title: string;
  why: string;
  how: string;
  measures: string;
  canStart: boolean;
  reason: string | null;
  suggested: boolean;
}

export interface Tests {
  running: RunningTest | null;
  past: PastTest[];
  options: TestOption[];
}

function readResult(raw: unknown): TestResult | null {
  const r = record(raw);
  return r && text(r.text) ? { text: text(r.text), clear: r.clear === true, thin: r.thin === true } : null;
}

function readRunning(raw: unknown): RunningTest | null {
  const r = record(raw);
  if (!r || !text(r.id) || !text(r.title) || r.status !== "running") return null;
  const part = r.part === "A" || r.part === "B" ? r.part : null;
  const answer = r.today_answer === "did" || r.today_answer === "skipped" ? r.today_answer : null;
  return {
    id: text(r.id), title: text(r.title), design: r.design === "abab" ? "abab" : "ab", start: text(r.start), end: text(r.end), measures: text(r.measures),
    ask: text(r.ask), part, day: count(r.day), of: count(r.of), todayAnswer: answer,
  };
}

function readPast(raw: unknown): PastTest | null {
  const r = record(raw);
  if (!r || !text(r.id) || !text(r.title) || (r.status !== "finished" && r.status !== "stopped")) return null;
  return { id: text(r.id), title: text(r.title), status: r.status, start: text(r.start), end: text(r.end), result: readResult(r.result) };
}

function readOption(raw: unknown): TestOption | null {
  const r = record(raw);
  if (!r || !text(r.cat) || !text(r.title)) return null;
  return {
    cat: text(r.cat), title: text(r.title), why: text(r.why), how: text(r.how), measures: text(r.measures), canStart: r.can_start === true,
    reason: text(r.reason) || null, suggested: r.suggested === true,
  };
}

export function readTests(raw: unknown): Tests | undefined {
  const body = record(raw);
  if (!body || body.status !== "success") return undefined;
  return {
    running: readRunning(body.running),
    past: (Array.isArray(body.finished) ? body.finished : []).map(readPast).filter((p): p is PastTest => p !== null),
    options: (Array.isArray(body.catalogue) ? body.catalogue : []).map(readOption).filter((o): o is TestOption => o !== null),
  };
}

/** "Day 9 of 14, a week with the habit". Plain words; a day outside the plan says nothing wrong. */
export function runningLine(test: RunningTest): string {
  const where = test.part === "B" ? "a week with the habit" : test.part === "A" ? "a week as usual" : "";
  return `Day ${test.day} of ${test.of}${where ? `, ${where}` : ""}`;
}

/** Whether today's step can be answered: only on a day with the habit, and the answer can still be changed. */
export const canAnswerToday = (test: RunningTest): boolean => test.part === "B";

/** One line under a finished test: what it said, or that it was stopped (which is fine). */
export function pastLine(test: PastTest): string {
  if (test.status === "stopped") return "You stopped this one early, which is fine.";
  return test.result?.text ?? "There was nothing to compare this time.";
}

/** The tests a person may start now, suggested ones first (the order the server sent otherwise). */
export function startable(options: TestOption[]): TestOption[] {
  return [...options].sort((a, b) => Number(b.suggested) - Number(a.suggested)).filter((o) => o.canStart);
}

/* ── Reviews ───────────────────────────────────────────── */

interface ReviewPart {
  id: string;
  text: string;
}

export interface Review {
  id: string;
  kind: "week" | "month";
  title: string;
  start: string;
  end: string;
  parts: ReviewPart[];
  note: string;
}

export function readReviews(raw: unknown): Review[] {
  const body = record(raw);
  const list = Array.isArray(body?.reviews) ? (body!.reviews as unknown[]) : [];
  const out: Review[] = [];
  for (const item of list) {
    const r = record(item);
    if (!r || !text(r.id) || (r.kind !== "week" && r.kind !== "month")) continue;
    const parts = (Array.isArray(r.parts) ? r.parts : []).map((p) => ({ id: text(record(p)?.id), text: text(record(p)?.text) })).filter((p) => p.id && p.text);
    if (parts.length === 0) continue;
    out.push({ id: text(r.id), kind: r.kind, title: text(r.title) || "Your review", start: text(r.start), end: text(r.end), parts, note: text(r.note) });
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "30 Nov to 6 Dec" from two ISO dates; an unreadable date gives an empty string rather than a wrong one. */
export function dayRange(start: string, end: string): string {
  const one = (iso: string): string | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : null;
  };
  const a = one(start);
  const b = one(end);
  return a && b ? `${a} to ${b}` : "";
}

/** The review a link such as /insights?review=week:2026-11-30 points at, or the newest when none is named or it is not there. */
export function pickReview(reviews: Review[], wanted: string | null): Review | null {
  return reviews.find((r) => r.id === wanted) ?? reviews[0] ?? null;
}

/* ── The connections map ───────────────────────────────── */

interface MapNode {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface MapLink {
  id: string;
  from: string;
  to: string;
  /** 1 to 3, drawn as the thickness of the line. */
  steps: 1 | 2 | 3;
  sentence: string;
  /** How sure, in words. */
  sure: string;
  days: number;
  /** Things to keep in mind, from the engine's own words. */
  caveat: string;
  sources: Array<{ title: string; url: string }>;
}

export interface ConnectionMap {
  nodes: MapNode[];
  links: MapLink[];
}

const ucfirst = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** How sure, in words, for a link between two logged things. A link seen in both halves of the logs is "clearer"; nothing is a score. */
export function sureWords(item: Pick<Association, "strength" | "status" | "n_days">): string {
  const base = `${ucfirst(item.strength)} link, ${item.n_days} days logged together`;
  return item.status === "repeated_pattern" ? `${base}, seen in two periods` : base;
}

/**
 * The links the server sent as a map: each thing that appears in a link is a point on a circle (in a fixed order, so the map does not move between visits),
 * each link is a line between two points. Only links with two named series are drawn; the same pair is drawn once. Never invents a link.
 */
export function buildMap(insights: Association[], size = 320): ConnectionMap {
  const links: MapLink[] = [];
  const seen = new Set<string>();
  for (const item of insights) {
    const [x, y] = item.domains ?? [];
    if (!x || !y || x === y) continue;
    const key = [x, y].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({
      id: item.id, from: x, to: y, steps: strengthSteps(item.strength), sentence: `${sentence(item.text)}.`, sure: sureWords(item), days: item.n_days, caveat: caveats(item.text),
      sources: (item.sources ?? []).filter((s) => s.source_url?.startsWith("https://")).map((s) => ({ title: s.title || "Read more", url: s.source_url as string })),
    });
  }
  const ids = [...new Set(links.flatMap((l) => [l.from, l.to]))].sort();
  const c = size / 2;
  const r = size * 0.36;
  const nodes = ids.map((id, i) => {
    const angle = (2 * Math.PI * i) / Math.max(ids.length, 1) - Math.PI / 2;
    return { id, label: topic(id), x: Math.round((c + r * Math.cos(angle)) * 10) / 10, y: Math.round((c + r * Math.sin(angle)) * 10) / 10 };
  });
  return { nodes, links };
}

/** What a screen reader hears for a line of the map. */
export const linkLabel = (link: MapLink): string => `${ucfirst(topic(link.from))} and ${topic(link.to)}. ${link.sure}. Tap for the sentence and where it comes from.`;
