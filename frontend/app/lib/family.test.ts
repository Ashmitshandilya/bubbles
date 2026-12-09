import { describe, expect, it } from "vitest";
import { blankReading, clock, entryRef, readAttention, readOverview, readSave, readSummary, readView, readingBody, readingProblem, safetyLines, seriesFor, shortDate, splitReading, summaryPath, type Reading } from "./family";

const person = { id: "a1b2c3d4e5f6", name: "Mum", age_band: "65-74", sex: "female", sex_label: "Female", conditions: [{ id: "high_bp", label: "High blood pressure" }], note: null };

describe("readOverview", () => {
  it("reads the consent, the people and the lists, and a locked account has no people", () => {
    const o = readOverview({ status: "success", consent: { id: "family_care", title: "t", description: "d", text_version: "v", text_hash: "h", available: true, granted: true, decision: "granted" },
      people: [person], options: { max_people: 2, age_bands: ["18-49"], sexes: [{ id: "female", label: "Female" }], conditions: [{ id: "high_bp", label: "High blood pressure" }],
        symptoms: [{ id: "cough", label: "Cough", urgent: false }, { id: "chest_pain", label: "Chest pain", urgent: true }], sugar_when: ["fasting"], skip_reasons: ["forgot"], summary_days: [30, 90] } });
    expect(o?.consent?.granted).toBe(true);
    expect(o?.people[0]).toMatchObject({ id: "a1b2c3d4e5f6", name: "Mum", ageBand: "65-74", sexLabel: "Female" });
    expect(o?.options.symptoms.map((s) => s.urgent)).toEqual([false, true]);
    expect(o?.options.summaryDays).toEqual([30, 90]);
    const locked = readOverview({ status: "success", consent: { id: "family_care", title: "t", text_hash: "h", granted: false }, people: [], kept_people: 1, options: {} });
    expect(locked?.people).toEqual([]);
    expect(locked?.keptPeople).toBe(1);
  });
  it("refuses an answer that is not a success", () => {
    expect(readOverview({ status: "error" })).toBeNull();
    expect(readOverview(null)).toBeNull();
  });
});

describe("readView", () => {
  const raw = {
    status: "success", person, attention: [{ level: "urgent", title: "This may need urgent care", action: "Call 112 or take Mum to the nearest emergency department now.", reason: "x", lines: ["a"], what: "Blood pressure 190/125 mmHg", date: "2026-12-08", time: "08:00" }],
    latest: { bp: { type: "bp", id: "1", date: "2026-12-08", time: "08:00", text: "Blood pressure 190/125 mmHg", attention: { level: "urgent", action: "Call 112", title: "t", lines: [] } }, sugar: null, weight: null, pulse: null },
    recent_readings: [{ type: "bp", id: "1", date: "2026-12-08", time: "08:00", text: "Blood pressure 190/125 mmHg", level: "urgent" }],
    recent_symptoms: [], visits: [], questions: [{ id: "q1", text: "Why?" }], medicines: [{ id: "m1", name: "Tablet", describe: "daily at 08:00", kind: "regular", dose_label: null }],
    today: { items: [{ schedule_id: "m1", name: "Tablet", time: "08:00", status: "due", dose_label: null }], as_needed: [] },
  };
  it("keeps the server's urgent words as they came", () => {
    const v = readView(raw);
    expect(v?.attention[0].action).toBe("Call 112 or take Mum to the nearest emergency department now.");
    expect(v?.latest.bp?.attention?.level).toBe("urgent");
  });
  it("shows a series with no readings as a gap (null), never a value", () => {
    const v = readView(raw);
    expect(v?.latest.sugar).toBeNull();
    expect(v?.latest.weight).toBeNull();
  });
  it("reads doses and medicines", () => {
    const v = readView(raw);
    expect(v?.doses).toEqual([{ scheduleId: "m1", name: "Tablet", doseLabel: null, time: "08:00", status: "due" }]);
    expect(v?.medicines[0].describe).toBe("daily at 08:00");
  });
  it("drops a card that has no action", () => {
    expect(readAttention({ level: "urgent" })).toBeNull();
    expect(readAttention({ level: "fine", action: "x" })).toBeNull();
  });
});

describe("readSave", () => {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  it("tells a saved answer from a safety answer from a problem", async () => {
    expect((await readSave(json(201, { status: "success", person }))).kind).toBe("saved");
    const safety = await readSave(json(201, { status: "not_saved", safety: { kind: "crisis", message: "### Hi" } }));
    expect(safety).toMatchObject({ kind: "safety", safety: { kind: "crisis", message: "### Hi" } });
    expect(await readSave(json(422, { detail: "Choose a symptom from the list" }))).toEqual({ kind: "problem", message: "Choose a symptom from the list" });
    expect((await readSave(new Response("oops", { status: 500 }))).kind).toBe("problem");
  });
});

describe("the reading form", () => {
  const f = blankReading("2026-12-08");
  it("asks for what is missing before sending, and keeps the top number above the bottom one", () => {
    expect(readingProblem({ ...f, type: "bp" })).toMatch(/both numbers/);
    expect(readingProblem({ ...f, type: "bp", systolic: "80", diastolic: "90" })).toMatch(/top number should be higher/);
    expect(readingProblem({ ...f, type: "bp", systolic: "128", diastolic: "82" })).toBeNull();
    expect(readingProblem({ ...f, type: "sugar", value: "" })).toMatch(/blood sugar/);
    expect(readingProblem({ ...f, type: "weight", kg: "61,5" })).toBeNull();
    expect(readingProblem({ ...f, type: "pulse", bpm: "x" })).toMatch(/pulse/);
  });
  it("builds the request body with the numbers as numbers", () => {
    expect(readingBody({ ...f, type: "bp", systolic: "128", diastolic: "82", time: "08:30" })).toEqual({ type: "bp", date: "2026-12-08", time: "08:30", systolic: 128, diastolic: 82 });
    expect(readingBody({ ...f, type: "sugar", value: "5,5", unit: "mmol/L", when: "fasting" })).toMatchObject({ type: "sugar", value: 5.5, unit: "mmol/L", when: "fasting" });
    expect(readingBody({ ...f, type: "weight", kg: "61.5" })).toMatchObject({ kg: 61.5 });
  });
});

describe("seriesFor", () => {
  const r = (date: string, time: string, text: string): Reading => ({ id: date + time, type: "bp", date, time, text, level: null });
  it("gives 30 days, one point a day (the last one), and leaves a missing day as a gap", () => {
    const pts = seriesFor("bp", [r("2026-12-08", "08:00", "Blood pressure 130/80 mmHg"), r("2026-12-08", "20:00", "Blood pressure 128/78 mmHg"), r("2026-12-05", "08:00", "Blood pressure 140/90 mmHg")], "2026-12-08");
    expect(pts).toHaveLength(30);
    expect(pts[29]).toEqual({ label: "8/12", value: 128 });
    expect(pts[26].value).toBe(140);
    expect(pts[27].value).toBeNull();
    expect(pts[28].value).toBeNull();
    expect(pts.filter((p) => p.value !== null)).toHaveLength(2);
  });
  it("reads each kind of reading", () => {
    const one = (text: string, type: Reading["type"]) => seriesFor(type, [{ ...r("2026-12-08", "08:00", text), type }], "2026-12-08")[29].value;
    expect(one("Blood sugar 99 mg/dL (fasting)", "sugar")).toBe(99);
    expect(one("Weight 61.5 kg", "weight")).toBe(61.5);
    expect(one("Pulse 72 per minute", "pulse")).toBe(72);
  });
});

describe("small helpers", () => {
  it("splits a reading into its value and unit", () => {
    expect(splitReading("Blood pressure 128/82 mmHg")).toEqual({ value: "128/82", unit: "mmHg" });
    expect(splitReading("Blood sugar 99 mg/dL (fasting)")).toEqual({ value: "99", unit: "mg/dL (fasting)" });
    expect(splitReading("Weight 61.5 kg")).toEqual({ value: "61.5", unit: "kg" });
  });
  it("writes times and dates plainly", () => {
    expect(clock("08:05")).toBe("8:05 am");
    expect(clock("00:00")).toBe("12:00 am");
    expect(clock("13:30")).toBe("1:30 pm");
    expect(shortDate("2026-12-08")).toBe("8 Dec");
    expect(summaryPath("abc", 30)).toBe("/family/summary?person=abc&days=30");
  });
  it("turns the server's plain markdown into lines of text", () => {
    expect(safetyLines("### Hello\n\n- one\nSome **bold** words")).toEqual([{ kind: "h", text: "Hello" }, { kind: "li", text: "one" }, { kind: "p", text: "Some bold words" }]);
    expect(safetyLines(undefined)).toEqual([]);
  });
});

describe("readSummary", () => {
  it("reads a series with no readings as a gap", () => {
    const s = readSummary({ status: "success", person, window_days: 30, from: "2026-11-09", to: "2026-12-08", note: "n", medicines_note: "m",
      readings: [{ type: "bp", label: "Blood pressure", count: 0, gap: "No blood pressure readings in these 30 days.", trend: [], readings: [] }], medicines: [], symptoms: [], visits: [], questions: [] });
    expect(s?.readings[0]).toMatchObject({ count: 0, gap: "No blood pressure readings in these 30 days.", trend: [] });
    expect(readSummary({ status: "error" })).toBeNull();
  });
});

describe("entryRef", () => {
  it("joins the day and the id the way the server reads them", () => {
    expect(entryRef({ date: "2026-12-09", id: "ab12cd" })).toBe("2026-12-09_ab12cd");
  });
});
