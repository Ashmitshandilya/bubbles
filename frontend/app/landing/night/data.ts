// What the landing says and the sample numbers it shows. Everything here is sample data, and the page says so.
import type { SignalName } from "../../../components/scan/Data";

export const LEDE = "Bubbles is a health companion that listens, remembers and connects the dots over time. It never diagnoses.";

export const CHAPTERS = [
  { id: "hero", label: "Body" },
  { id: "why", label: "Why" },
  { id: "noise", label: "Noise" },
  { id: "scan", label: "Scan" },
  { id: "features", label: "Features" },
  { id: "play", label: "Play" },
  { id: "chat", label: "Talk" },
  { id: "learn", label: "Learns" },
  { id: "trust", label: "Trust" },
  { id: "final", label: "Start" },
] as const;
export type ChapterId = (typeof CHAPTERS)[number]["id"];

export const MARQUEE_TOP = ["listens", "remembers", "connects the dots", "never diagnoses"];
export const MARQUEE_BOTTOM = ["sleep", "mood", "water", "cycle", "heart", "meals", "movement", "stress"];

export const WEEK_DAYS = ["Mon 1", "Tue 2", "Wed 3", "Thu 4", "Fri 5", "Sat 6", "Sun 7"];
/** [text, day index, kind]: "s" is something to ask about, "c" a calm one. */
export const WEEK_CHIPS: readonly (readonly [string, number, ("s" | "c")?])[] = [
  ["6h 40m sleep", 0], ["low energy", 0, "s"], ["1.4 L water", 1], ["cramps", 1, "s"], ["9,102 steps", 2], ["mood 7/10", 2, "c"],
  ["Cycle day 26", 3, "s"], ["headache", 3, "s"], ["58.2 kg", 4], ["3 coffees", 4], ["68 bpm", 5], ["slept 5h 10m", 5], ["calm evening", 6, "c"], ["2 glasses water", 6],
];

/** [organ, name, what it reads, side of the body the label sits on]. */
export const CALLS: readonly (readonly [string, string, string, -1 | 1])[] = [
  ["brain", "Brain", "Sleep and mood", -1], ["thyroid", "Thyroid", "Energy", 1], ["lungs", "Lungs", "Breath and stress", -1],
  ["heart", "Heart", "Resting heart rate", 1], ["liver", "Liver", "Drinks", -1], ["stomach", "Stomach", "Meals", 1],
  ["kidneys", "Kidneys", "Water", 1], ["intestines", "Gut", "Gut days", -1], ["uterus", "Cycle", "Period and phase", -1],
];
export const PINK_ORGANS = ["uterus", "ovaries"];

export const CLOSE_UPS = [
  { key: "brain", title: "Your sleep, next to your mood.", body: "Short nights and low days, side by side in your own logs. A link is only mentioned once your days have shown it.", tie: "Sleep · mood" },
  { key: "heart", title: "Your heart, next to your week.", body: "Resting heart rate from a watch or a quick note, read against how much you moved and slept.", tie: "Heart rate · movement" },
  { key: "uterus", title: "Your cycle, next to your energy.", body: "Which days of the month feel lighter or heavier for you, learned from you and never from a textbook average.", tie: "Cycle · energy" },
] as const;

export const FEATURES = [
  { key: "talk", name: "Talk", title: "Talk like you'd text a friend.", body: "Bubbles answers from your own logs, sentence by sentence. Each sentence is checked before you see it, and anything urgent comes first." },
  { key: "log", name: "Log", title: "Log a whole day in one sentence.", body: "Write it the way you'd say it. Clear things are saved at once. Symptoms and medicine are always asked first." },
  { key: "patterns", name: "Patterns", title: "See what moves together.", body: "On days after you slept longer, your mood tended to be higher. From your own logs, and never called a cause." },
  { key: "cycle", name: "Cycle", title: "Your cycle, learned from you.", body: "Predictions come from your last cycles. The fertile window is an estimate, never contraception." },
  { key: "fitness", name: "Fitness", title: "Readiness in words, never a score.", body: "How ready you look today and why, from sleep, soreness and yesterday. Tap what's true today." },
  { key: "care", name: "Care", title: "Walk into the doctor's ready.", body: "Bubbles drafts the questions from your own weeks, so nothing gets forgotten in a seven minute visit." },
] as const;

export const TALK_DEMO = [
  { who: "me", text: "I've had a headache three afternoons in a row." },
  { who: "bot", text: "That sounds tiring, and three in a row is worth a closer look." },
  { who: "bot", text: "On those days you logged less water, about 1.2 litres." },
  { who: "bot", text: "If one comes on suddenly and badly, or with a stiff neck, see a doctor today." },
] as const;

export const SLEEP_SERIES: (number | null)[] = [7.1, 6.4, 6.8, null, 5.9, 7.3, 6.6, 6.9, 7.4, null, 6.2, 6.5, 7.3, 7.3];
export const MOOD_SERIES: (number | null)[] = [7, 6, 6, 5, 5, 7, 7, 6, 8, null, 6, 6, 7, 7];
export const DAY_LABELS = ["25 Nov", "26 Nov", "27 Nov", "28 Nov", "29 Nov", "30 Nov", "1 Dec", "2 Dec", "3 Dec", "4 Dec", "5 Dec", "6 Dec", "7 Dec", "Today"];

export const FITNESS_REASONS = {
  sleep: "Under 6 hours of sleep, so go easier",
  sore: "Sore legs, so skip heavy leg work",
  big: "A big day yesterday, so recovery counts",
} as const;
export const FITNESS_DEFAULT = ["Slept close to your usual", "No soreness logged", "Yesterday was a normal day"];
export const FITNESS_WORDS = ["Ready for a full day", "Ready for a moderate day", "Take it lighter today", "A rest day would suit you"];

export const CARE_QUESTIONS = [
  { text: "Headaches on 3 afternoons this week. Could water be part of it?", on: true },
  { text: "Sleep under 6 hours on 4 nights", on: true },
  { text: "Is it worth checking iron or vitamin D?", on: false },
];

/** [value, name, what Bubbles would say, signal colour]. */
export const PLAY_SIGNALS: readonly (readonly [string, string, string, SignalName])[] = [
  ["6.8 h", "Sleep", "Under your usual 7. A steady bedtime this week could help.", "sleep"],
  ["1.4 L", "Water", "A little low today. Want a nudge after lunch?", "water"],
  ["7/10", "Mood", "A good day. What made it good?", "mood"],
  ["Day 14", "Cycle", "Mid-cycle. Some people feel more energy now. Do you?", "cycle"],
  ["68 bpm", "Heart", "Resting heart rate, within your usual range.", "move"],
  ["9,102", "Steps", "Nice. About your weekly average.", "move"],
  ["Ready", "Fitness", "Ready for a moderate day.", "fitness"],
  ["Low", "Energy", "Low energy on two days after short sleep.", "mood"],
];
/** Linked pairs in the playground: indexes into PLAY_SIGNALS with a sample ledger (guesses that held, of those scored). */
export const PLAY_LINKS = [
  { a: 0, b: 2, held: 8, guesses: 11 },
  { a: 2, b: 5, held: 3, guesses: 4 },
] as const;

export const CHAT_STEPS = [
  "You write like you'd text a friend.",
  "Anything urgent is checked first, before any model sees it.",
  "The reply arrives sentence by sentence, each one checked.",
  "Your own numbers are drawn right into the answer.",
  "Anything it noticed is asked, never assumed.",
];
export const CHAT_BUBBLES = [
  "That sounds draining, and it makes sense to look at both together.",
  "In your logs, longer nights were followed by better moods.",
  "This week you averaged 6.5 hours, a little under your usual 7.",
];

/** One guess per dot on the learning ring: 1 held, 0 did not. */
export const GUESSES = [1, 1, 0, 1, 1, 1, 0, 1, 1, 1];

export const TRUST = [
  { title: "Not a diagnosis.", body: "Bubbles notices and asks. It never names what you have, and it always tells you when to see a doctor." },
  { title: "A gap is a gap.", body: "A day with no log is shown as missing, never as healthy. No green ticks for things nobody measured." },
  { title: "What you write stays yours.", body: "Names are swapped for roles before anything leaves for a model. Nothing one partner writes reaches the other. No ads, no selling." },
  { title: "Emergencies come first.", body: "Words that sound urgent are checked by fixed rules before any AI sees them, and the answer is plain: what to do now, and who to call. In India, 112." },
] as const;

export const FOOTER_EMERGENCY = "In an emergency in India, call 112. For mental health support, Tele-MANAS 14416.";
