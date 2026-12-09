/** Pure logic for /status: turns the public /health answer into three fixed rows. No user data is shown or stored. */

export type StatusState = "up" | "down" | "unconfirmed";

export type StatusRow = { label: string; state: StatusState; note: string };

export const STATUS_WORDS: Record<StatusState, string> = { up: "Up", down: "Down", unconfirmed: "Not confirmed" };

type Health = { status?: string; services?: Record<string, string | undefined> };

/** The three rows, from a /health answer (or null when the API did not answer). */
export function statusRows(health: Health | null): StatusRow[] {
  const services = health?.services ?? {};
  const answering = health?.status === "healthy";
  const chat = services.chat === "healthy" && answering;
  const look = services.nightly_look;
  return [
    {
      label: "The app",
      state: answering ? "up" : "down",
      note: answering ? "Bubbles is answering." : "Bubbles is not answering right now.",
    },
    {
      label: "Chat",
      state: chat ? "up" : "down",
      note: chat ? "Talk can reply." : "Talk cannot reply right now.",
    },
    {
      label: "The nightly look",
      state: look === "ok" ? "up" : "unconfirmed",
      note:
        look === "ok"
          ? "The daily look over logs ran in the last day."
          : "No daily look has been confirmed in the last day. This is a gap, not an outage.",
    },
  ];
}
