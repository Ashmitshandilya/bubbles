// What the landing, /features and /safety say, and the sample numbers the landing shows. Every number here is sample data, and
// the landing says so beside it.

export const LEDE = "Tell Bubbles about your day in your own words. It reads your sleep, mood, water, cycle and symptoms together and answers from your own logs. It never diagnoses.";

export type Level = "low" | "usual" | "high";

/** The hero's card: three sample days, each answered the way the product answers ("your usual" first, then what went with it). */
export const WHY_EXAMPLES = [
  {
    key: "headache",
    ask: "Headache",
    feeling: "Headache and low energy",
    changed: [
      { name: "Sleep", today: "5 h 10 m", usual: "7 h", at: 0.34, level: "low" as Level },
      { name: "Water by 4 pm", today: "1 glass", usual: "4 glasses", at: 0.2, level: "low" as Level },
      { name: "Steps", today: "6,400", usual: "6,000", at: 0.56, level: "usual" as Level },
    ],
    before: "Short nights with little water came before a headache on 6 of your last 8 such days.",
    gap: "Meals are not logged today.",
    step: "Have two glasses of water before 6 pm, then say how your head feels.",
    receipt: {
      what: "8 sample days with a short night and little water",
      yes: "a headache followed",
      days: [
        { when: "2 Nov", log: "Slept 5 h 20 m, 1 glass by 4 pm. Headache.", yes: true },
        { when: "6 Nov", log: "Slept 4 h 50 m, 2 glasses by 4 pm. Headache.", yes: true },
        { when: "11 Nov", log: "Slept 5 h 40 m, 1 glass by 4 pm. No headache.", yes: false },
        { when: "15 Nov", log: "Slept 5 h, 1 glass by 4 pm. Headache.", yes: true },
        { when: "23 Nov", log: "Slept 5 h 30 m, 2 glasses by 4 pm. Headache.", yes: true },
        { when: "29 Nov", log: "Slept 5 h 50 m, 1 glass by 4 pm. No headache.", yes: false },
        { when: "8 Dec", log: "Slept 4 h 40 m, 0 glasses by 4 pm. Headache.", yes: true },
        { when: "19 Dec", log: "Slept 5 h 10 m, 1 glass by 4 pm. Headache.", yes: true },
      ],
      step: "From today: 1 glass of water by 4 pm, against your usual 4.",
    },
  },
  {
    key: "sleep",
    ask: "Bad night",
    feeling: "Could not fall asleep",
    changed: [
      { name: "Coffee after 2 pm", today: "2 cups", usual: "0 cups", at: 0.86, level: "high" as Level },
      { name: "Screens before bed", today: "Yes", usual: "Mostly no", at: 0.8, level: "high" as Level },
      { name: "Mood", today: "6 of 10", usual: "7 of 10", at: 0.44, level: "usual" as Level },
    ],
    before: "Afternoon coffee was followed by a later sleep time on 5 of 7 days.",
    gap: "No wind down time logged this week.",
    step: "Try no coffee after 2 pm for a week. Bubbles will tell you if it made a difference.",
    receipt: {
      what: "7 sample days with coffee after 2 pm",
      yes: "sleep came later",
      days: [
        { when: "3 Nov", log: "Coffee at 3 pm. Asleep 40 minutes later than usual.", yes: true },
        { when: "7 Nov", log: "Coffee at 4 pm. Asleep 55 minutes later than usual.", yes: true },
        { when: "12 Nov", log: "Coffee at 2.30 pm. Asleep at the usual time.", yes: false },
        { when: "18 Nov", log: "Coffee at 5 pm. Asleep 1 hour later than usual.", yes: true },
        { when: "27 Nov", log: "Coffee at 3 pm. Asleep at the usual time.", yes: false },
        { when: "4 Dec", log: "Coffee at 4 pm. Asleep 35 minutes later than usual.", yes: true },
        { when: "16 Dec", log: "Coffee at 3.30 pm. Asleep 45 minutes later than usual.", yes: true },
      ],
      step: "From today: 2 cups of coffee after 2 pm, against your usual none.",
    },
  },
  {
    key: "low",
    ask: "Feeling low",
    feeling: "Flat and tired",
    changed: [
      { name: "Cycle", today: "Day 26", usual: "28 day cycle", at: 0.9, level: "usual" as Level },
      { name: "Time outside", today: "0 m", usual: "30 m", at: 0.12, level: "low" as Level },
      { name: "Sleep", today: "6 h 50 m", usual: "7 h", at: 0.47, level: "usual" as Level },
    ],
    before: "The days just before your period were lower days in 3 of your last 4 cycles.",
    gap: "Water is not logged today.",
    step: "A ten minute walk if it feels possible. If low days stay for two weeks, talk to a doctor.",
    receipt: {
      what: "Your last 4 sample cycles, the days before each period",
      yes: "lower days",
      days: [
        { when: "Sep", log: "Mood 5 of 10 in the days before, against 7 usually.", yes: true },
        { when: "Oct", log: "Mood 7 of 10 in the days before, against 7 usually.", yes: false },
        { when: "Nov", log: "Mood 4 of 10 in the days before, against 7 usually.", yes: true },
        { when: "Dec", log: "Mood 5 of 10 in the days before, against 7 usually.", yes: true },
      ],
      step: "From today: no time outside yet, against your usual 30 minutes.",
    },
  },
] as const;

export const WHY_SAFETY = "Sudden or severe? Do not wait for an app. In India, call 112.";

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
