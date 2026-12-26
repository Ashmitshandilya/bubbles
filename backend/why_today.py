"""Why do I feel like this today? Today against the person's own usual, what went with this feeling before in their own logs (with day counts), what
is not logged, and one small thing to try.

Pure: why_api.py loads the logs and passes them in. No model, no score, no diagnosis. A missing log is a gap, never a zero and never "fine".

* **Usual** is the person's own median of the 28 days before, at least MIN_USUAL logged days, and a difference counts only beyond their own spread.
* **Went with it before** is a count, never a cause, and is said only when it was clearly more common on those days than on the others (FISHER_P keeps
  a chance run of a few days from being reported).
* **Safety comes first** and lives outside this module's numbers: why_api.py triages today's symptom logs with the safety engine and, when that finds
  anything, this answer is replaced by the engine's own fixed wording.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from math import comb
from statistics import median
from typing import Any

import baselines
import data_answers

FEELINGS = {"headache": "Headache", "sleep": "Bad night", "low": "Feeling low", "tired": "Tired"}

USUAL_DAYS = 28          # how far back "your usual" reaches
MIN_USUAL = 5            # logged days needed to say what is usual
MIN_OUTCOME = 5          # days with this feeling (and the signal logged) needed to compare
MIN_WITH = 3             # of those, how many must have had the signal
MIN_GAP = 0.25           # how much more common than on other days
FISHER_P = 0.03          # one-sided; a chance run is not reported
BEFORE_PERIOD_DAYS = 5
FIRST_PERIOD_DAYS = 3
BY_NOW_FROM_HOUR = 11    # before this, "water so far today" says nothing yet, so yesterday is compared
MAX_BEFORE, MAX_GAPS = 3, 4

NOTE = "From your own logs. Not a diagnosis and not a cause."
_SYMPTOM_NOTE = " A day with no {word} logged counts as a day without one."


@dataclass(frozen=True)
class Signal:
    key: str
    series: str
    name: str            # how today's row is called
    side: str            # the direction that is looked at: "low" or "high"
    offset: int          # days from the feeling day: 0 the same day (sleep is dated by the morning), -1 the day before
    floor: float         # the smallest difference worth naming
    had: str             # "On 6 of your last 8 headache days, <had>."
    gap: str             # said when there is nothing logged
    usual_word: str      # "Not enough <usual_word> logged yet..."
    log: str             # the tracker a button can open
    step: str


SIGNALS = (
    Signal("sleep", "sleep_hours", "Sleep last night", "low", 0, 0.5, "you had slept less than your usual", "Last night's sleep is not logged.", "nights", "sleep",
           "Give tonight an early start: put the phone away half an hour before you want to sleep."),
    Signal("water", "water", "Water so far today", "low", 0, 250.0, "you had logged less water than your usual", "No water is logged yet today.", "days of water",
           "hydration", "Have a glass of water now and another in an hour or two."),
    Signal("movement", "activity_minutes", "Movement yesterday", "low", -1, 10.0, "you had moved less than your usual the day before",
           "Yesterday's movement is not logged.", "days of movement", "activity", "A ten minute walk today, if it feels possible."),
    Signal("coffee", "caffeine_drinks", "Tea and coffee yesterday", "high", -1, 1.0, "you had logged more tea or coffee the day before",
           "Yesterday's tea and coffee are not logged.", "days of drinks", "hydration", "Keep tea and coffee at or under your usual today."),
    Signal("screen", "screen_hours", "Screen time yesterday", "high", -1, 1.0, "you had logged more screen time the day before",
           "Yesterday's screen time is not logged.", "days of screen time", "eyes", "Keep the last half hour before bed away from screens."),
)
_GO_GENTLY = "Go gently today and plan an early night."
_SUPPORT_STEP = "Tell someone you trust how today feels, or talk it through with me."
_CARE = {
    "headache": "If headaches keep coming back or feel different from your usual ones, see a doctor.",
    "tired": "If tiredness goes on for two weeks, mention it to a doctor.",
    "low": "If low days go on for two weeks, talk to a doctor.",
    "sleep": "If bad nights go on for a few weeks, mention it to a doctor.",
}
_OUTCOME = {"headache": ("headache days", "days"), "tired": ("tired days", "days"), "low": ("lower mood days", "days"), "sleep": ("shorter nights", "nights")}
# (signal, feeling) -> the prediction ledger's link, so a link that has held up for this person can be said with its record
_LEDGER = {("sleep", "low"): ("sleep_hours", "mood"), ("water", "low"): ("hydration_ml", "mood"), ("coffee", "sleep"): ("caffeine_drinks", "sleep_hours"),
           ("screen", "sleep"): ("screen_hours", "sleep_hours")}

Series = dict[date, float]


@dataclass
class Logs:
    today: date
    hour: int = 12                                             # the person's local hour
    series: dict[str, Series] = field(default_factory=dict)    # sleep_hours, mood, hydration_ml, activity_minutes, caffeine_drinks, screen_hours
    water_by_now: Series = field(default_factory=dict)         # per day with any water logged: how much of it was in by this time of day
    headache: set[date] = field(default_factory=set)
    tired: set[date] = field(default_factory=set)
    starts: list[date] = field(default_factory=list)           # logged period starts, oldest first (empty when the cycle is not part of this)
    next_period: date | None = None
    cycle_length: int | None = None
    cycle_missing: bool = False                                # they track periods but none is logged yet
    fluid_restricted: bool = False
    hold: bool = False                                         # a recent hard moment: support, not counting
    record: dict[tuple[str, str], tuple[int, int]] = field(default_factory=dict)   # earned ledger links: (right, of)


# ---- the question ------------------------------------------------------------------------------------------------------------

_NOW = r"(?: (?:today|right now|this morning|this afternoon|this evening|tonight|now))"
_DEGREE = r"(?:(?:so|this|really|very) )?"
_QUESTIONS: tuple[tuple[str, re.Pattern[str]], ...] = tuple((feeling, re.compile(pattern)) for feeling, pattern in (
    ("headache", rf"why (?:do i have|have i got|am i having|did i get) (?:a |such a |this )?(?:(?:really )?bad )?(?:headache|migraine){_NOW}?"),
    ("headache", rf"why (?:does my head hurt|is my head (?:hurting|aching|pounding)){_NOW}?"),
    ("tired", rf"why (?:am i|do i feel|am i feeling) {_DEGREE}(?:tired|exhausted|drained|sleepy){_NOW}?"),
    ("low", rf"why (?:am i|do i feel|am i feeling) {_DEGREE}(?:low|sad|down|flat){_NOW}"),
    ("sleep", r"why (?:did i sleep (?:so )?(?:badly|bad|poorly)|(?:was|is) my sleep (?:so )?(?:bad|poor)|couldn't i sleep)(?: last night)?"),
    ("auto", rf"why (?:do i|am i) (?:feel|feeling) (?:like this|this way|so off|off){_NOW}"),
))


def detect(text: str) -> str | None:
    """The feeling asked about ("auto" for "why do I feel like this today?"), only when the whole message is that question; else None. A message that
    says anything more ("...since the fight", "...lately") is left to the model."""
    t = str(text or "").lower().replace("’", "'")
    t = " ".join(re.sub(r"[?!.,]+", " ", t).split())
    t = re.sub(r"^(?:(?:hey|hi|ok|okay|so|and|ugh|bubbles) )+|(?: bubbles)$", "", t)
    return next((feeling for feeling, pattern in _QUESTIONS if pattern.fullmatch(t)), None)


# ---- usual and today ---------------------------------------------------------------------------------------------------------

def usual_of(series: Series, before: date, floor: float, days: int = USUAL_DAYS) -> tuple[float, float] | None:
    """(usual, the difference that counts) from the logged days before ``before``; None when there are too few."""
    values = [series[d] for d in sorted(series) if 0 < (before - d).days <= days]
    if len(values) < MIN_USUAL:
        return None
    mid, spread = baselines.usual(values)
    return mid, max(floor, spread)


def level_of(value: float, usual: tuple[float, float]) -> str:
    mid, threshold = usual
    return "low" if value <= mid - threshold else "high" if value >= mid + threshold else "usual"


def _show(key: str, value: float) -> str:
    if key == "water":
        return data_answers.fmt("water", value)
    if key in ("sleep", "screen"):
        return data_answers.hours(value)
    if key == "movement":
        return data_answers.fmt("activity", value)
    if key == "mood":
        return data_answers.fmt("mood", value)
    n = int(round(value))
    return f"{n} {'cup' if n == 1 else 'cups'}"


def _row(key: str, name: str, value: float, usual: tuple[float, float]) -> dict[str, Any]:
    mid = usual[0]
    at = round(min(0.96, max(0.04, value / (2 * mid))), 2) if mid > 0 else None   # the usual sits in the middle of the bar
    return {"key": key, "name": name, "today": _show(key, value), "usual": _show(key, mid), "level": level_of(value, usual), "at": at}


def _water_is_yesterday(logs: Logs, feeling: str | None) -> bool:
    return feeling == "sleep" or logs.hour < BY_NOW_FROM_HOUR


def _today_rows(logs: Logs, feeling: str | None) -> tuple[list[dict], list[dict]]:
    """Today's rows (what differs first) and the gaps."""
    rows, gaps = [], []
    for s in SIGNALS:
        name, gap, floor = s.name, s.gap, s.floor
        series = logs.series.get(s.series, {})
        day = logs.today + timedelta(days=s.offset)
        if s.key == "water":
            if _water_is_yesterday(logs, feeling):
                series, day, name, gap = logs.series.get("hydration_ml", {}), logs.today - timedelta(days=1), "Water yesterday", "Yesterday's water is not logged."
            else:
                series = logs.water_by_now
        value = series.get(day)
        if value is None:
            # sleep and water are always worth naming; the rest only for someone who logs them
            if s.key in ("sleep", "water") or series:
                gaps.append({"key": s.key, "text": gap, "log": s.log})
            continue
        usual = usual_of(series, day, floor)
        if usual is None:
            gaps.append({"key": s.key, "text": f"Not enough {s.usual_word} logged yet to know your usual.", "log": s.log})
            continue
        if value or usual[0]:   # "0 cups, usual 0 cups" says nothing
            rows.append(_row(s.key, name, value, usual))
    mood = logs.series.get("mood", {})
    if logs.today in mood:
        usual = usual_of(mood, logs.today, 0.75)
        if usual:
            rows.append(_row("mood", "Mood today", mood[logs.today], usual))
    elif mood:
        gaps.append({"key": "mood", "text": "Your mood is not logged today.", "log": "mood"})
    rows.sort(key=lambda r: r["level"] == "usual")
    return rows, gaps


def _cycle_row(logs: Logs) -> tuple[dict | None, set[str]]:
    """Where today sits in the cycle, and which cycle signals apply today."""
    if not logs.starts:
        return None, set()
    day = (logs.today - logs.starts[-1]).days + 1
    now: set[str] = set()
    if day <= FIRST_PERIOD_DAYS:
        now.add("period")
    words = f"Day {day}"
    until = (logs.next_period - logs.today).days if logs.next_period else None
    if until is not None and 0 < until <= BEFORE_PERIOD_DAYS:
        now.add("before_period")
        words += f", period expected in about {until} {'day' if until == 1 else 'days'}"
    if day > 60:   # a long silence: the day number would be a guess
        return None, set()
    usual = f"{logs.cycle_length} day cycle" if logs.cycle_length else "not enough cycles yet"
    at = round(min(0.96, max(0.04, day / logs.cycle_length)), 2) if logs.cycle_length else None
    return {"key": "cycle", "name": "Your cycle", "today": words, "usual": usual, "level": "usual", "at": at}, now


# ---- what went with it before ------------------------------------------------------------------------------------------------

def _outcome_days(logs: Logs, feeling: str) -> tuple[set[date], set[date]]:
    """(days with this feeling, the other days there is something to compare with), today left out."""
    today = logs.today
    if feeling in ("headache", "tired"):
        hit = {d for d in getattr(logs, feeling) if d < today}
        logged = {d for name in ("sleep_hours", "mood", "hydration_ml", "activity_minutes") for d in logs.series.get(name, {}) if d < today}
        return hit, logged - hit
    series = logs.series.get("mood" if feeling == "low" else "sleep_hours", {})
    past = {d: v for d, v in series.items() if d < today}
    usual = usual_of(past, today, 1.0 if feeling == "low" else 0.75, days=10_000)
    if usual is None:
        return set(), set()
    hit = {d for d, v in past.items() if level_of(v, usual) == "low"}
    return hit, set(past) - hit


def _fisher(with_: int, of: int, other_with: int, other_of: int) -> float:
    """One-sided: how likely a split at least this uneven is by chance."""
    total, marked = of + other_of, with_ + other_with
    return sum(comb(marked, k) * comb(total - marked, of - k) for k in range(with_, min(of, marked) + 1)) / comb(total, of)


def _flags(logs: Logs, s: Signal, feeling: str) -> dict[date, bool]:
    """For each day with a feeling-day to compare: did the signal happen (by the signal's offset)? Days without the log are absent."""
    offset = -1 if s.key == "water" and feeling == "sleep" else s.offset
    series = logs.series.get("hydration_ml" if s.key == "water" else s.series, {})
    past = {d: v for d, v in series.items() if d < logs.today}
    usual = usual_of(past, logs.today, s.floor, days=10_000)
    if usual is None:
        return {}
    return {d - timedelta(days=offset): level_of(v, usual) == s.side for d, v in past.items()}


def _cycle_flags(logs: Logs, key: str, days: set[date]) -> dict[date, bool]:
    """Only days the logged starts can answer for: a future start is never assumed."""
    if key == "period":
        return {d: any(0 <= (d - s).days < FIRST_PERIOD_DAYS for s in logs.starts) for d in days if logs.starts and d >= logs.starts[0]}
    if len(logs.starts) < 2:
        return {}
    first, last = logs.starts[0] - timedelta(days=BEFORE_PERIOD_DAYS), logs.starts[-1]
    return {d: any(0 < (s - d).days <= BEFORE_PERIOD_DAYS for s in logs.starts) for d in days if first <= d < last}


def _went_with(logs: Logs, feeling: str, today_off: set[str]) -> list[dict[str, Any]]:
    hit, other = _outcome_days(logs, feeling)
    if len(hit) < MIN_OUTCOME:
        return []
    named, unit = _OUTCOME[feeling]
    candidates = [(s.key, s.had, _flags(logs, s, feeling)) for s in SIGNALS
                  if not (feeling == "sleep" and s.key == "sleep")]
    if feeling == "sleep":
        candidates = [(k, "you had logged less water than your usual the day before" if k == "water" else had, flags) for k, had, flags in candidates]
    candidates += [("before_period", "it was in the five days before a period", _cycle_flags(logs, "before_period", hit | other)),
                   ("period", "it was in the first days of a period", _cycle_flags(logs, "period", hit | other))]
    found = []
    for key, had, flags in candidates:
        mine, rest = [flags[d] for d in hit if d in flags], [flags[d] for d in other if d in flags]
        with_, of, other_with, other_of = sum(mine), len(mine), sum(rest), len(rest)
        if of < MIN_OUTCOME or other_of < MIN_OUTCOME or with_ < MIN_WITH:
            continue
        gap = with_ / of - other_with / other_of
        if gap < MIN_GAP or _fisher(with_, of, other_with, other_of) > FISHER_P:
            continue
        record = logs.record.get(_LEDGER.get((key, feeling), ("", "")))
        found.append((key in today_off, gap, {
            "key": key,
            "text": f"On {with_} of your last {of} {named}, {had}. That was so on {other_with} of {other_of} other {unit}.",
            "record": f"Bubbles' own guesses about this link have been right {record[0]} of {record[1]} times." if record else None}))
    found.sort(key=lambda f: (f[0], f[1]), reverse=True)   # what is also true today comes first
    return [item for _today, _gap, item in found[:MAX_BEFORE]]


# ---- the answer --------------------------------------------------------------------------------------------------------------

def _auto_feeling(logs: Logs) -> str | None:
    if logs.today in logs.headache:
        return "headache"
    if logs.today in logs.tired:
        return "tired"
    for feeling, name, floor in (("low", "mood", 1.0), ("sleep", "sleep_hours", 0.75)):
        series = logs.series.get(name, {})
        usual = usual_of(series, logs.today, floor)
        if usual and logs.today in series and level_of(series[logs.today], usual) == "low":
            return feeling
    return None


def _step(logs: Logs, feeling: str | None, today_off: list[str], before: list[dict], gaps: list[dict]) -> dict[str, Any] | None:
    if feeling == "low" and logs.hold:
        return {"text": _SUPPORT_STEP, "log": None}
    went = [b["key"] for b in before if b["key"] in today_off]
    steps = {s.key: (s.step, s.log) for s in SIGNALS}
    steps.update({"before_period": (_GO_GENTLY, None), "period": (_GO_GENTLY, None)})
    for key in went + [k for k in steps if k in today_off]:
        if key == "water" and logs.fluid_restricted:   # a care team limits their fluids: never suggest drinking more
            continue
        return {"text": steps[key][0], "log": steps[key][1]}
    if feeling == "low":
        return {"text": _SUPPORT_STEP, "log": None}
    for g in gaps:
        if g.get("log") and not (g["key"] == "water" and logs.fluid_restricted):
            return {"text": f"Log your {'water' if g['key'] == 'water' else g['key']} so the next answer has more to go on.", "log": g["log"]}
    return None


def _headline(rows: list[dict]) -> str:
    compared = [r for r in rows if r["key"] != "cycle"]
    if not compared:
        return "There is not enough logged yet to compare today with your usual."
    n = sum(1 for r in compared if r["level"] != "usual")
    if not n:
        return "Nothing in your logs is far from your usual today."
    return "One thing is different from your usual today." if n == 1 else f"{n} things are different from your usual today."


def build(logs: Logs, feeling: str | None = None) -> dict[str, Any]:
    """The answer for one feeling (None: taken from today's logs, if anything there points to one). Never raises on missing data."""
    feeling = feeling if feeling in FEELINGS else _auto_feeling(logs)
    rows, gaps = _today_rows(logs, feeling)
    cycle, cycle_now = _cycle_row(logs)
    if cycle:
        rows.append(cycle)
    elif logs.cycle_missing:
        gaps.append({"key": "cycle", "text": "No period start is logged, so your cycle is not part of this.", "log": "cycle"})
    today_off = [r["key"] for s in SIGNALS for r in rows if r["key"] == s.key and r["level"] == s.side] + sorted(cycle_now)
    held = feeling == "low" and logs.hold
    before = _went_with(logs, feeling, set(today_off)) if feeling and not held else []
    if feeling and not held and not before:
        hit, _other = _outcome_days(logs, feeling)
        if len(hit) < MIN_OUTCOME:
            gaps.append({"key": "before", "text": f"Not enough {_OUTCOME[feeling][0]} logged yet to see what went with them.", "log": None})
    step = _step(logs, feeling, today_off, before, gaps)
    note = NOTE + (_SYMPTOM_NOTE.format(word=feeling if feeling == "headache" else "tiredness") if before and feeling in ("headache", "tired") else "")
    return {
        "state": "ready" if any(r["key"] != "cycle" for r in rows) else "thin",
        "feeling": {"key": feeling, "label": FEELINGS[feeling]} if feeling else None,
        "feelings": [{"key": k, "label": v} for k, v in FEELINGS.items()],
        "headline": _headline(rows),
        "changed": rows,
        "before": before,
        "gaps": [{"key": g["key"], "text": g["text"]} for g in gaps[:MAX_GAPS]],
        "step": step,
        "care": _CARE.get(feeling) if feeling else None,
        "safety": None,
        "note": note,
    }


def chat_text(answer: dict[str, Any]) -> str:
    """The same answer as a chat reply."""
    if answer["safety"]:
        return answer["safety"]["text"]
    parts = [answer["headline"]]
    rows = [f"{r['name']}: {r['today']}" + (f" (usual {r['usual']})" if r["key"] != "cycle" else "") for r in answer["changed"]]
    if rows:
        parts.append("\n".join(rows))
    if answer["before"]:
        parts.append("What went with it before:\n" + "\n".join(b["text"] + (f" {b['record']}" if b["record"] else "") for b in answer["before"]))
    if answer["gaps"]:
        parts.append(" ".join(g["text"] for g in answer["gaps"]))
    if answer["step"]:
        parts.append("One thing to try: " + answer["step"]["text"])
    if answer["care"]:
        parts.append(answer["care"])
    parts.append(f"{answer['note']} {answer['urgent']}")
    return "\n\n".join(parts)
