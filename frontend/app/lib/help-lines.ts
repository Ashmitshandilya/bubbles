/**
 * The Help now sheet's numbers (India). Each one was checked against the official page named beside it (Muse Round 5,
 * accessed 2026-12-28): 112 MHA ERSS, Tele-MANAS PIB, 181 and 1098 Ministry of Women and Child Development, the tobacco
 * quitline DoSJE, poison information AIIMS NPIC. KIRAN (1800-599-0019) merged into Tele-MANAS and is not shown.
 * The safety replies in chat get their numbers from the server (backend/safe_harbor.py); these are the same services.
 */
export interface HelpLine {
  id: string;
  name: string;
  /** As people say it. */
  number: string;
  /** A second number for the same service, if it has one. */
  alt?: string;
  note: string;
}

export const HELP_LINES: readonly HelpLine[] = [
  { id: "emergency", name: "Emergency", number: "112", note: "Police, fire and ambulance, anywhere in India." },
  { id: "tele-manas", name: "Tele-MANAS", number: "14416", alt: "1800-891-4416", note: "Free mental health support, day and night, in 20 languages." },
  { id: "women", name: "Women Helpline", number: "181", note: "Open 24 hours. In West Bengal, call 112." },
  { id: "child", name: "Child Helpline", number: "1098", note: "For a child in danger or in need, day and night." },
  { id: "poison", name: "Poison information (AIIMS)", number: "1800-116-117", note: "If someone swallowed or breathed in something harmful." },
  { id: "tobacco", name: "Tobacco quitline", number: "1800-11-2356", note: "Support to stop smoking or chewing tobacco." },
];

/** A tel: link for a number written with spaces or dashes. Nothing ever dials by itself: the phone asks first. */
export function telLink(number: string): string {
  return `tel:${number.replace(/[^\d+]/g, "")}`;
}

/** The event that opens the sheet from anywhere (the app bar button, search, a page). */
export const HELP_EVENT = "bubbles:help";

export function openHelp(): void {
  window.dispatchEvent(new Event(HELP_EVENT));
}
