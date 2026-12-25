// The answer behind "Why do I feel like this today?" (GET /me/why, backend why_today.py). The server words and counts everything;
// the card only shows it, so this reads the response tolerantly and computes nothing.

export interface WhyChange { key: string; name: string; today: string; usual: string; level: "low" | "usual" | "high"; at: number | null }

export interface Why {
  state: "ready" | "thin" | "safety";
  feeling: string | null;
  feelings: Array<{ key: string; label: string }>;
  headline: string;
  changed: WhyChange[];
  before: Array<{ key: string; text: string; record: string | null }>;
  gaps: Array<{ key: string; text: string }>;
  step: { text: string; log: string | null } | null;
  care: string | null;
  safety: string | null;
  note: string;
  urgent: string;
}

/** The trackers a step's button may open. */
const LOG_LABEL: Record<string, string> = { hydration: "Log water", sleep: "Log sleep", mood: "Log mood", symptoms: "Log a symptom", activity: "Log movement" };

export function stepLink(log: string | null): { href: string; label: string } | null {
  return log && LOG_LABEL[log] ? { href: `/${log}?log=1`, label: LOG_LABEL[log] } : null;
}

export const whyPath = (feeling: string | null) => (feeling ? `/me/why?feeling=${encodeURIComponent(feeling)}` : "/me/why");

const rec = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(rec) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Null when the answer is not one (a failed or unknown response), so the card says it could not load instead of showing an empty answer. */
export function readWhy(raw: unknown): Why | null {
  const r = rec(raw);
  const state = r.state === "ready" || r.state === "thin" || r.state === "safety" ? r.state : null;
  if (!state) return null;
  const step = rec(r.step);
  return {
    state,
    feeling: str(rec(r.feeling).key) || null,
    feelings: list(r.feelings).filter((f) => str(f.key) && str(f.label)).map((f) => ({ key: str(f.key), label: str(f.label) })),
    headline: str(r.headline),
    changed: list(r.changed).map((c, i) => ({
      key: str(c.key) || String(i),
      name: str(c.name),
      today: str(c.today),
      usual: str(c.usual),
      level: c.level === "low" || c.level === "high" ? c.level : "usual",
      at: typeof c.at === "number" && Number.isFinite(c.at) ? Math.min(1, Math.max(0, c.at)) : null,
    })),
    before: list(r.before).filter((b) => str(b.text)).map((b, i) => ({ key: str(b.key) || String(i), text: str(b.text), record: str(b.record) || null })),
    gaps: list(r.gaps).filter((g) => str(g.text)).map((g, i) => ({ key: str(g.key) || String(i), text: str(g.text) })),
    step: str(step.text) ? { text: str(step.text), log: str(step.log) || null } : null,
    care: str(r.care) || null,
    safety: str(rec(r.safety).text) || null,
    note: str(r.note),
    urgent: str(r.urgent),
  };
}
