// Pure reading of the "For you" part of GET /today (and POST /me/inbox/{id}). No React: unit-tested in inbox.test.ts.
// Anything the server did not send in the expected shape is dropped, so a bad answer shows no card rather than a broken one.

type InboxStatus = "new" | "useful" | "later" | "fewer" | "answered";
export type InboxAction = "useful" | "later" | "fewer";

interface InboxOption {
  id: string;
  label: string;
  /** A link option opens a page; any other option is answered with a tap. */
  href?: string;
}

interface InboxSource {
  title: string;
  name?: string;
  url?: string;
}

/** A drafted note for a doctor's visit, from the person's own symptom log (a care card only). Plain lines; nothing is sent anywhere. */
export interface VisitNote {
  title: string;
  lines: string[];
}

export interface InboxItem {
  id: string;
  kind: string;
  area: string | null;
  text: string;
  why: { evidence: string; sure: string; note: string; sources: InboxSource[] };
  status: InboxStatus;
  options: InboxOption[];
  answer: string | null;
  reply: string | null;
  draft: VisitNote | null;
}

export interface Inbox {
  enabled: boolean;
  items: InboxItem[];
}

const STATUSES: readonly string[] = ["new", "useful", "later", "fewer", "answered"];

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const text = (value: unknown): string => (typeof value === "string" ? value : "");

function readOption(raw: unknown): InboxOption | null {
  const o = record(raw);
  if (!o || !text(o.id) || !text(o.label)) return null;
  const href = text(o.href);
  // A link may only stay inside the app: a path from this site, never another address.
  return { id: text(o.id), label: text(o.label), ...(href.startsWith("/") && !href.startsWith("//") ? { href } : {}) };
}

function readSource(raw: unknown): InboxSource | null {
  const s = record(raw);
  if (!s || !text(s.title)) return null;
  const url = text(s.url);
  return { title: text(s.title), name: text(s.name) || undefined, url: /^https:\/\//.test(url) ? url : undefined };
}

function readDraft(raw: unknown): VisitNote | null {
  const d = record(raw);
  const lines = (Array.isArray(d?.lines) ? d!.lines : []).filter((l): l is string => typeof l === "string" && l.trim() !== "");
  return d && text(d.title) && lines.length > 0 ? { title: text(d.title), lines } : null;
}

/** The note as one block of text for the clipboard: the title, then one line each. */
export const noteText = (note: VisitNote): string => [note.title, "", ...note.lines].join("\n");

export function readItem(raw: unknown): InboxItem | null {
  const item = record(raw);
  const why = record(item?.why);
  if (!item || !text(item.id) || !text(item.text) || !why || !STATUSES.includes(text(item.status))) return null;
  const options = Array.isArray(record(item.ask)?.options) ? (record(item.ask)!.options as unknown[]) : [];
  return {
    id: text(item.id),
    kind: text(item.kind),
    area: text(item.area) || null,
    text: text(item.text),
    why: {
      evidence: text(why.evidence),
      sure: text(why.sure),
      note: text(why.note),
      sources: (Array.isArray(why.sources) ? why.sources : []).map(readSource).filter((s): s is InboxSource => s !== null),
    },
    status: text(item.status) as InboxStatus,
    options: options.map(readOption).filter((o): o is InboxOption => o !== null),
    answer: text(item.answer) || null,
    reply: text(item.reply) || null,
    draft: readDraft(item.draft),
  };
}

export function readInbox(raw: unknown): Inbox | undefined {
  const body = record(raw);
  if (!body || typeof body.enabled !== "boolean") return undefined;
  const items = Array.isArray(body.items) ? body.items.map(readItem).filter((i): i is InboxItem => i !== null) : [];
  return { enabled: body.enabled, items };
}

/** What a person can still do with a card: set aside ("Not now", "Fewer like this") cards are gone, answered and useful ones stay as a quiet line. */
export const isShown = (item: InboxItem): boolean => item.status !== "later" && item.status !== "fewer";

/** A question can be answered once; Useful, Not now and Fewer like this are offered only while nothing has been done with the card. */
export const canAct = (item: InboxItem): boolean => item.status === "new";

/** The line under a card after something was done with it. Plain words, and never a score. */
export function afterNote(item: InboxItem): string | null {
  if (item.status === "answered") return item.reply ?? "Thanks, noted.";
  if (item.status === "useful") return "Thanks, noted. I will show more like this.";
  return null;
}

/** Cards in the order the server sent them, with what the person just did laid over them. */
export function merged(items: InboxItem[], changes: Record<string, InboxItem>): InboxItem[] {
  return items.map((item) => changes[item.id] ?? item).filter(isShown);
}

/** The Today lede may already say the same sentence (it is the same earned link); a card that repeats it word for word is left out so the page says it once. */
export function withoutLede(items: InboxItem[], lede: string | null): InboxItem[] {
  const said = (lede ?? "").trim();
  return said ? items.filter((item) => !said.startsWith(item.text.trim())) : items;
}
