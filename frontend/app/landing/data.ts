// What /features, /safety and the public page footer say.

export const FEATURES = [
  { key: "talk", name: "Talk", title: "Talk like you'd text a friend.", body: "Bubbles answers from your own logs, sentence by sentence. Each sentence is checked before you see it, and anything urgent comes first." },
  { key: "log", name: "Log", title: "Log a whole day in one sentence.", body: "Write it the way you'd say it. Clear things are saved at once. Symptoms and medicine are always asked first." },
  { key: "patterns", name: "Patterns", title: "See what moves together.", body: "Sleep, mood, water, activity and your cycle are read side by side. A link is only mentioned once your days have shown it." },
  { key: "cycle", name: "Cycle", title: "Your cycle, learned from you.", body: "Predictions come from your last cycles. The fertile window is an estimate, never contraception." },
  { key: "fitness", name: "Fitness", title: "Readiness in words, never a score.", body: "How ready you look today and why, from sleep, soreness and yesterday." },
  { key: "care", name: "Care", title: "Walk into the doctor's ready.", body: "Bubbles drafts the questions from your own weeks, so nothing gets forgotten in a seven minute visit." },
] as const;

export const TRUST = [
  { title: "Not a diagnosis.", body: "Bubbles notices and asks. It never names what you have, and it always tells you when to see a doctor." },
  { title: "A gap is a gap.", body: "A day with no log is shown as missing, never as healthy. No green ticks for things nobody measured." },
  { title: "What you write stays yours.", body: "Names are swapped for roles before anything leaves for a model. Nothing one partner writes reaches the other. No ads, no selling." },
  { title: "Emergencies come first.", body: "Words that sound urgent are checked by fixed rules before any AI sees them, and the answer is plain: what to do now, and who to call. In India, 112." },
] as const;

export const FOOTER_EMERGENCY = "In an emergency in India, call 112. For mental health support, Tele-MANAS 14416.";
