/**
 * The readable copy of "Download my data": one HTML page that opens in any browser, with a checklist of what is in it, then each
 * tracker, the documents (plans, journal, Mind check-ins and so on), the chats and community posts. Everything is escaped text:
 * nothing from the data can run as code or load anything. No styles from the network, no scripts.
 */
import type { ExportPayload } from "./wellness-types";

/** Plain names for the trackers (backend/health_logs.DOMAINS), in the order people think of them. */
const TRACKER_NAMES: Record<string, string> = {
  mood: "Mood",
  sleep: "Sleep",
  hydration: "Water",
  nutrition: "Meals",
  activity: "Activity",
  symptoms: "Symptoms and body map",
  cycle: "Cycle",
  weight: "Weight",
  vitals: "Vitals",
  eyes: "Eyes and screen time",
  medications: "Medicines",
  conditions: "Conditions",
  allergies: "Allergies",
  labs: "Lab results",
  reports: "Medical reports",
  visits: "Doctor visits",
};

/** Plain names for the stored documents (doc_store kinds); anything new falls back to its own name, made readable. */
const DOCUMENT_NAMES: Record<string, string> = {
  profile: "Profile",
  journal: "Journal",
  food_log: "Food log",
  workout_log: "Workouts",
  cycle_day: "Cycle days",
  plan: "Plans",
};

export interface ChecklistItem {
  label: string;
  state: "included" | "partial" | "missing";
  count: number;
}

const esc = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const human = (key: string) => key.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function trackerName(slug: string): string {
  return TRACKER_NAMES[slug] ?? human(slug);
}

function documentName(kind: string): string {
  return DOCUMENT_NAMES[kind] ?? human(kind);
}

/** What the download holds, part by part: shown in Settings after a download and at the top of the readable copy. */
export function checklist(data: ExportPayload): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const full = new Set(data.trackers_truncated ?? []);
  const slugs = [...new Set([...Object.keys(TRACKER_NAMES), ...Object.keys(data.trackers ?? {}), ...(data.trackers_missing ?? [])])];
  for (const slug of slugs) {
    if ((data.trackers_missing ?? []).includes(slug)) items.push({ label: trackerName(slug), state: "missing", count: 0 });
    else if (data.trackers && slug in data.trackers) items.push({ label: trackerName(slug), state: full.has(slug) ? "partial" : "included", count: data.trackers[slug].length });
  }
  items.push({ label: "Plans, journal, Mind and other saved pages", state: data.documents_truncated ? "partial" : "included", count: data.documents.length });
  items.push({
    label: "Chats with Bubbles",
    state: data.chats_included === false || !data.chats ? "missing" : data.chats.truncated ? "partial" : "included",
    count: data.chats?.messages.length ?? 0,
  });
  items.push({ label: "Community posts and comments", state: data.community_included === false ? "missing" : "included", count: (data.community?.posts.length ?? 0) + (data.community?.comments.length ?? 0) });
  return items;
}

function dateText(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return d.toLocaleString("en-IN", dateOnly ? { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" } : { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function valueText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function table(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "<p>Nothing saved.</p>";
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => k !== "id" && k !== "date");
  const head = `<tr><th>When</th>${keys.map((k) => `<th>${esc(human(k))}</th>`).join("")}</tr>`;
  const body = rows.map((r) => `<tr><td>${esc(dateText(r.date))}</td>${keys.map((k) => `<td>${esc(valueText(r[k]))}</td>`).join("")}</tr>`).join("");
  return `<div class="scroll"><table>${head}${body}</table></div>`;
}

const STATE_WORDS: Record<ChecklistItem["state"], string> = { included: "Included", partial: "Partly included (the newest part)", missing: "Could not be read this time" };

/** The whole readable page. `now` is only for the heading. */
export function readableExport(data: ExportPayload, now: Date = new Date()): string {
  const parts: string[] = [];
  const list = checklist(data);
  parts.push(`<h2>What is in this copy</h2><ul class="check">${list
    .map((i) => `<li class="${i.state}"><strong>${esc(i.label)}</strong>: ${esc(STATE_WORDS[i.state])}${i.state === "missing" ? "" : `, ${i.count} ${i.count === 1 ? "item" : "items"}`}</li>`)
    .join("")}</ul>`);
  if (list.some((i) => i.state !== "included")) parts.push("<p>Anything not fully included can be downloaded again later from Settings, Your data.</p>");

  parts.push("<h2>Trackers</h2>");
  for (const [slug, entries] of Object.entries(data.trackers ?? {}).sort((a, b) => Object.keys(TRACKER_NAMES).indexOf(a[0]) - Object.keys(TRACKER_NAMES).indexOf(b[0]))) {
    if (!entries.length) continue;
    parts.push(`<h3>${esc(trackerName(slug))} (${entries.length})</h3>${table(entries as Record<string, unknown>[])}`);
  }

  const byKind = new Map<string, Record<string, unknown>[]>();
  for (const doc of data.documents as Record<string, unknown>[]) {
    const kind = typeof doc.kind === "string" ? doc.kind : "other";
    byKind.set(kind, [...(byKind.get(kind) ?? []), doc]);
  }
  parts.push("<h2>Plans, journal and other saved pages</h2>");
  if (!byKind.size) parts.push("<p>Nothing saved.</p>");
  for (const [kind, docs] of byKind) {
    parts.push(`<h3>${esc(documentName(kind))} (${docs.length})</h3>`);
    for (const doc of docs) {
      const payload = (doc.payload && typeof doc.payload === "object" ? doc.payload : doc) as Record<string, unknown>;
      const text = typeof payload.text === "string" ? payload.text : "";
      parts.push(
        `<div class="doc"><p class="when">${esc(dateText(payload.created_at ?? doc.created_at ?? doc.updated_at))}</p>${
          text ? `<p class="text">${esc(text)}</p>` : `<pre>${esc(JSON.stringify(payload, null, 2))}</pre>`
        }</div>`,
      );
    }
  }

  parts.push("<h2>Chats with Bubbles</h2>");
  if (!data.chats) parts.push("<p>The chats could not be read this time.</p>");
  else if (!data.chats.messages.length) parts.push("<p>No chats yet.</p>");
  else {
    const titles = new Map(data.chats.conversations.map((c) => [c.id, c.title || "Chat"]));
    let current = "";
    for (const m of data.chats.messages) {
      if (m.conversation_id !== current) {
        current = m.conversation_id;
        parts.push(`<h3>${esc(titles.get(current) ?? "Chat")}</h3>`);
      }
      parts.push(`<p class="msg ${m.role === "user" ? "me" : "bubbles"}"><span>${m.role === "user" ? "You" : "Bubbles"}, ${esc(dateText(m.created_at))}</span>${esc(m.content)}</p>`);
    }
  }

  if (data.community && (data.community.posts.length || data.community.comments.length)) {
    parts.push("<h2>Community</h2>");
    for (const p of data.community.posts) parts.push(`<p class="msg me"><span>Post, ${esc(dateText(p.created_at))}</span>${esc(p.body)}</p>`);
    for (const c of data.community.comments) parts.push(`<p class="msg me"><span>Comment, ${esc(dateText(c.created_at))}</span>${esc(c.body)}</p>`);
  }

  const style =
    "body{font:16px/1.5 system-ui,sans-serif;color:#1f1a24;background:#fff;max-width:960px;margin:0 auto;padding:24px}" +
    "h1{font-size:28px}h2{margin-top:32px;border-top:1px solid #ddd;padding-top:16px}h3{margin-top:20px}" +
    ".scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}" +
    "th{background:#f6f2f8}.check li{margin:4px 0}.check .partial strong,.check .missing strong{color:#8a3b00}" +
    ".doc{border:1px solid #ddd;border-radius:12px;padding:8px 12px;margin:8px 0}.when{color:#555;margin:0;font-size:14px}.text{white-space:pre-wrap;margin:4px 0 0}" +
    "pre{white-space:pre-wrap;font-size:13px;margin:4px 0 0}.msg{white-space:pre-wrap;margin:8px 0;padding:8px 12px;border-radius:12px;background:#f6f2f8}" +
    ".msg.me{background:#fde8f0}.msg span{display:block;font-size:13px;color:#555}";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>My Bubbles data</title><style>${style}</style></head><body><h1>My Bubbles data</h1><p>Downloaded ${esc(
    dateText(now.toISOString()),
  )}. This page stays on your device; keep it somewhere private. The JSON file from the same screen holds the same data for other apps.</p>${parts.join("")}</body></html>`;
}

export function readableFilename(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `bubbles-my-data-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.html`;
}
