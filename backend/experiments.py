"""Small tests on yourself (plan 5.6): Bubbles proposes one tiny habit change from a reviewed catalogue, the person runs it for a few weeks, and Bubbles
compares the days with and without it in plain words.

Rules this module keeps (tests pin each one):

* **Nothing medical.** The catalogue holds habits only: no medicine, supplement, fasting, dose or diet. A water experiment is never offered to someone
  whose care team restricts fluids.
* **A fixed design.** Seven days as usual (the baseline), then seven days with the habit. The four-week version repeats it (A, B, A, B) and is the
  person's choice. Any experiment can be stopped at any time and leaves nothing behind but the fact that it was stopped.
* **Honest counting.** A day with the habit counts only when the person said they did it. A day they did not answer is left out, never read as "no".
  A day with no log of the outcome is left out, never read as zero.
* **Cautious numbers.** The difference in medians (or in the share of days, for headaches) with a 95% interval built from a block bootstrap that keeps
  runs of days together, widened for how much one day follows the next and for the few days in a test. If the interval holds zero the answer is
  "No clear difference this time".
* **Words, never a verdict.** A result says "a little" or "somewhat", always "One test is not proof", never a cause, never a score.

The documents are signed ``experiment`` documents in ``doc_store`` (one per run), so there is no schema change and "delete all my data" removes them.
Pure functions come first; the functions that read and write the person's documents are at the end.
"""
from __future__ import annotations

import random
from datetime import date, datetime, timedelta, timezone
from statistics import mean, median
from typing import Any

import doc_store

KIND = "experiment"
BASELINE_DAYS = 7
ON_DAYS = 7
DESIGNS = {"ab": ("A", "B"), "abab": ("A", "B", "A", "B")}     # each letter is seven days: A as usual, B with the habit
MIN_GROUP = 5               # logged days needed in each part before anything is compared
MIN_HISTORY = 14            # days the outcome was logged in the last 28 before a test is proposed
MAX_KEEP = 20               # finished and stopped experiments kept per person
REPS = 2000
BLOCK = 2                   # days kept together when the logs are resampled (a test is only seven days a part, so longer runs would leave too little to shuffle)
WIDEN = 1.2                 # a small test is noisier than its bootstrap says; the interval is widened (calibrated by simulation in tests/test_experiments.py)
MAX_LAG1 = 0.6
PROPOSE_GAP_DAYS = 14       # a proposal that was shown is not shown again sooner
MIN_EVENTS = 2              # headaches logged in the last 28 days before the water test is offered (a test needs something to change)

NOT_PROOF = "One test is not proof."
NO_DIFFERENCE = "No clear difference this time."
THIN = "There were not enough logged days to compare this time. A test needs at least {need} days logged in each part. You can try it again whenever you like."
CAVEAT = {"share": "Days without a logged symptom are counted as days without a headache, which may not always be true."}

# id -> what the person reads and how it is measured.
#   outcomes: the series to measure, in order of preference (the first one the person logs enough of is used)
#   lag:      the habit is done on day d, its effect is looked for on day d + lag (sleep is logged the morning after)
#   goals:    main goals from setup that fit (everyone fits when the goal is "just exploring" or not set)
#   pair:     the stored-source link in ``rag_links`` that says why it might help
CATALOGUE: dict[str, dict[str, Any]] = {
    "screens_off": {
        "title": "Screens away 30 minutes before bed", "subject": "the nights after you kept screens away",
        "ask": "Did you keep screens away for 30 minutes before bed?", "outcomes": ["sleep_quality", "sleep_hours"], "lag": 1, "goals": ["sleep", "stress_mood"],
        "why": "A quieter half hour before bed is a common sleep habit. This tests whether it matters for you.", "pair": "food-sleep",
        "how": "For the first week, do what you usually do. For the second week, put screens away 30 minutes before you go to bed."},
    "walk_after_lunch": {
        "title": "A 10-minute walk after lunch", "subject": "the days you walked after lunch",
        "ask": "Did you take a short walk after lunch?", "outcomes": ["mood"], "lag": 0, "goals": ["stress_mood", "fitness_weight"],
        "why": "A short walk is an easy way to move a little. This tests whether it changes how your day feels.", "pair": "activity-mood",
        "how": "For the first week, do what you usually do. For the second week, walk for about 10 minutes after lunch. Skip it on a day it does not feel right."},
    "water_by_noon": {
        "title": "Water by noon", "subject": "the days you had water by noon",
        "ask": "Did you have a glass of water by noon?", "outcomes": ["headache"], "lag": 0, "goals": ["understand_symptoms", "food"],
        "why": "Drinking enough is one of the things people notice with headaches. This tests whether it matters for you.", "pair": "hydration-symptom",
        "how": "For the first week, do what you usually do. For the second week, have a glass of water by noon.", "blocked_by": "fluid_restricted"},
    "no_caffeine_after_2": {
        "title": "No tea or coffee after 2 pm", "subject": "the nights after you skipped tea and coffee after 2 pm",
        "ask": "Did you skip tea and coffee after 2 pm?", "outcomes": ["sleep_hours", "sleep_quality"], "lag": 1, "goals": ["sleep"],
        "why": "Caffeine late in the day can stay with you into the night. This tests whether it matters for you.", "pair": "food-sleep",
        "how": "For the first week, do what you usually do. For the second week, stop tea and coffee after 2 pm."},
    "wind_down": {
        "title": "A set wind-down time", "subject": "the nights after you kept to your wind-down time",
        "ask": "Did you start winding down at your set time?", "outcomes": ["sleep_hours"], "lag": 1, "goals": ["sleep", "stress_mood"],
        "why": "A regular wind-down helps some people fall asleep. This tests whether it does for you.", "pair": "food-sleep",
        "how": "For the first week, do what you usually do. For the second week, pick a time about an hour before bed and start winding down then every night."},
}
MEASURE: dict[str, dict[str, str]] = {   # outcome -> how a result reads
    "sleep_quality": {"kind": "rating", "stat": "median", "words": "were rated", "unit": "points on your rating scale"},
    "sleep_hours": {"kind": "hours", "stat": "median", "words": "had", "unit": "hours"},
    "mood": {"kind": "rating", "stat": "median", "words": "had a logged mood", "unit": "points"},
    "headache": {"kind": "share", "stat": "mean", "words": "had headaches logged", "unit": ""},
}
OUTCOME_NAME = {"sleep_quality": "your sleep rating", "sleep_hours": "how long you slept", "mood": "your logged mood", "headache": "headache days"}
FORBIDDEN = ("medicine", "medication", "supplement", "vitamin", "fasting", "dose", "dosage", "tablet", "pill", " mg", "calorie", "diet", "diagnos", "treat", "cure")


# --- the schedule (pure) -----------------------------------------------------------------------------------------------------------------

def schedule(start: date, design: str) -> list[tuple[str, date, date]]:
    """(part, first day, last day) for each seven-day part of a design."""
    out = []
    for i, part in enumerate(DESIGNS[design]):
        first = start + timedelta(days=BASELINE_DAYS * i)
        out.append((part, first, first + timedelta(days=BASELINE_DAYS - 1)))
    return out


def last_day(exp: dict[str, Any]) -> date:
    return schedule(date.fromisoformat(exp["start"]), exp["design"])[-1][2]


def part_of(exp: dict[str, Any], day: date) -> str | None:
    """"A" (as usual), "B" (with the habit) or None when the day is outside the test."""
    for part, first, last in schedule(date.fromisoformat(exp["start"]), exp["design"]):
        if first <= day <= last:
            return part
    return None


def is_over(exp: dict[str, Any], today: date) -> bool:
    """True once the last day is past and the outcome of that day (one lag later) could have been logged."""
    return today > last_day(exp) + timedelta(days=int(CATALOGUE[exp["cat"]]["lag"]))


# --- the numbers (pure) ----------------------------------------------------------------------------------------------------------------

def _stat(name: str, values: list[float]) -> float:
    return median(values) if name == "median" else mean(values)


def _lag1(values: list[float]) -> float:
    if len(values) < 10:
        return 0.0
    a, b = values[:-1], values[1:]
    ma, mb = mean(a), mean(b)
    sa, sb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b)
    if sa <= 0 or sb <= 0:
        return 0.0
    return max(0.0, min(MAX_LAG1, sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (sa * sb) ** 0.5))


def _resample(values: list[float], rng: random.Random, block: int) -> list[float]:
    n = len(values)
    block = max(1, min(block, n))
    out: list[float] = []
    while len(out) < n:
        s = rng.randrange(n - block + 1)
        out.extend(values[s:s + block])
    return out[:n]


def _t975(df: int) -> float:
    """The 97.5% point of Student's t for a small number of degrees of freedom (accurate to about 0.01 from 8 up)."""
    return 1.96 + 2.38 / df + 2.4 / df ** 2


def compare(off: list[float], on: list[float], stat: str = "median", *, seed: int = 20261208, reps: int = REPS) -> dict[str, Any]:
    """The difference ``stat(on) - stat(off)`` with a 95% interval. Both lists are in date order. The spread comes from a block bootstrap (runs of days
    are kept together), and the interval is widened for how much one day tends to follow the one before, for the few days in a test (Student's t),
    and by a fixed factor, so a chance difference is rarely called clear (the tests measure how often the interval holds the truth)."""
    diff = _stat(stat, on) - _stat(stat, off)
    rng = random.Random(seed)
    draws = [_stat(stat, _resample(on, rng, BLOCK)) - _stat(stat, _resample(off, rng, BLOCK)) for _ in range(reps)]
    centre = mean(draws)
    se = (sum((d - centre) ** 2 for d in draws) / reps) ** 0.5
    r = _lag1([v - mean(off) for v in off] + [v - mean(on) for v in on])   # around each part's own level, so the step the habit makes is not mistaken for drift
    half = _t975(len(off) + len(on) - 2) * se * ((1 + r) / (1 - r)) ** 0.5 * WIDEN
    lo, hi = diff - half, diff + half
    return {"diff": round(diff, 3), "lo": round(lo, 3), "hi": round(hi, 3), "clear": bool(lo > 0 or hi < 0), "n_off": len(off), "n_on": len(on)}


def outcome_values(exp: dict[str, Any], series: dict[str, dict[date, float | None]]) -> tuple[list[float], list[float]]:
    """(days as usual, days with the habit): the outcome on day d + lag for each exposure day d, in date order. A day with the habit counts only when the
    person said they did it; an unanswered or skipped day is left out; a day with no outcome logged is left out."""
    cat = CATALOGUE[exp["cat"]]
    lag = timedelta(days=int(cat["lag"]))
    outcome = series.get(exp["outcome"]) or {}
    done = set(exp.get("done") or [])
    off: list[float] = []
    on: list[float] = []
    for _part, first, last in schedule(date.fromisoformat(exp["start"]), exp["design"]):
        for k in range((last - first).days + 1):
            day = first + timedelta(days=k)
            value = outcome.get(day + lag)
            if value is None:
                continue
            part = part_of(exp, day)
            if part == "A":
                off.append(float(value))
            elif part == "B" and day.isoformat() in done:
                on.append(float(value))
    return off, on


def spread_of(values: list[float]) -> float:
    if len(values) < 3:
        return 0.0
    m = median(values)
    return median(abs(v - m) for v in values) * 1.4826


def sentence(exp: dict[str, Any], result: dict[str, Any]) -> str:
    """The one plain sentence for a finished test. Fixed templates; the numbers are the ones that were computed."""
    cat, measure = CATALOGUE[exp["cat"]], MEASURE[exp["outcome"]]
    if result.get("thin"):
        return THIN.format(need=MIN_GROUP)
    if not result["clear"]:
        return f"{NO_DIFFERENCE} {result['n_on']} days with it and {result['n_off']} days without it were compared, and they looked too alike to tell apart."
    diff, spread = result["diff"], float(result.get("spread") or 0)
    size = "a little" if spread and abs(diff) < 0.5 * spread else "somewhat"
    if measure["kind"] == "share":
        on_pct, off_pct = round(100 * result["on"]), round(100 * result["off"])
        fewer = diff < 0
        return (f"In your test, {cat['subject']} had headaches logged on {on_pct}% of days, against {off_pct}% of the other days: {size} {'fewer' if fewer else 'more'}. "
                f"{NOT_PROOF} {CAVEAT['share']}")
    if measure["kind"] == "hours":
        return f"In your test, {cat['subject']} had {size} {'more' if diff > 0 else 'less'} sleep (about {diff:+.1f} hours). {NOT_PROOF}"
    return f"In your test, {cat['subject']} {measure['words']} {size} {'higher' if diff > 0 else 'lower'} (about {diff:+.1f} {measure['unit']}). {NOT_PROOF}"


def analyse(exp: dict[str, Any], series: dict[str, dict[date, float | None]]) -> dict[str, Any]:
    """The result stored on a finished experiment: numbers and one sentence, never a verdict."""
    off, on = outcome_values(exp, series)
    if len(off) < MIN_GROUP or len(on) < MIN_GROUP:
        res: dict[str, Any] = {"thin": True, "clear": False, "n_off": len(off), "n_on": len(on)}
    else:
        seed = int.from_bytes(f"{exp['cat']}{exp['start']}".encode(), "big") % 2_000_000_011
        res = compare(off, on, MEASURE[exp["outcome"]]["stat"], seed=seed)
        res["spread"] = round(spread_of(off), 3)
        res["on"], res["off"] = round(_stat(MEASURE[exp["outcome"]]["stat"], on), 3), round(_stat(MEASURE[exp["outcome"]]["stat"], off), 3)
    res["text"] = sentence(exp, res)
    return res


# --- what can be proposed (pure) ---------------------------------------------------------------------------------------------------------

def logged_recently(series: dict[str, dict[date, float | None]], name: str, today: date, window: int = 28) -> int:
    return sum(1 for d, v in (series.get(name) or {}).items() if v is not None and 0 <= (today - d).days < window)


def events_recently(series: dict[str, dict[date, float | None]], name: str, today: date, window: int = 28) -> int:
    """Days in the window on which a yes/no series says yes."""
    return sum(1 for d, v in (series.get(name) or {}).items() if v and 0 <= (today - d).days < window)


def fits(cat_id: str, series: dict[str, dict[date, float | None]], today: date, goal: str | None, blocked: frozenset[str] = frozenset()) -> str | None:
    """The outcome to measure when this test suits the person, or None. It suits them when they log the outcome on 14 of the last 28 days, their goal
    from setup matches (or they are just exploring), and nothing about them rules it out."""
    cat = CATALOGUE[cat_id]
    if cat.get("blocked_by") in blocked:
        return None
    if goal not in (None, "just_exploring") and goal not in cat["goals"]:
        return None
    for outcome in cat["outcomes"]:
        if logged_recently(series, outcome, today) >= MIN_HISTORY and (MEASURE[outcome]["kind"] != "share" or events_recently(series, outcome, today) >= MIN_EVENTS):
            return outcome
    return None


def proposal(series: dict[str, dict[date, float | None]], today: date, goal: str | None, blocked: frozenset[str] = frozenset(),
             skip: frozenset[str] = frozenset()) -> dict[str, str] | None:
    """The one test to offer, or None: the first in the catalogue that fits and was not offered or declined lately."""
    for cat_id in CATALOGUE:
        if cat_id in skip:
            continue
        outcome = fits(cat_id, series, today, goal, blocked)
        if outcome:
            return {"cat": cat_id, "outcome": outcome}
    return None


# --- the person's documents ------------------------------------------------------------------------------------------------------------

def _key(cat: str, start: date) -> str:
    return f"{cat}:{start.isoformat()}"


def load_all(db: Any, uid: str) -> list[dict[str, Any]]:
    """Every experiment of this person, newest first. Documents that name something outside the catalogue are ignored."""
    rows = [d["payload"] for d in doc_store.list_docs(db, uid, KIND, MAX_KEEP * 2)]
    return sorted((r for r in rows if r.get("cat") in CATALOGUE and r.get("design") in DESIGNS and r.get("outcome") in MEASURE),
                  key=lambda r: str(r.get("start")), reverse=True)


def running(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    return next((r for r in rows if r.get("status") == "running"), None)


def start(db: Any, uid: str, cat_id: str, outcome: str, design: str, today: date) -> dict[str, Any]:
    """Begin a test today. Raises ValueError("unknown") for something outside the catalogue and ValueError("running") when one is already going."""
    if cat_id not in CATALOGUE or design not in DESIGNS or outcome not in CATALOGUE[cat_id]["outcomes"]:
        raise ValueError("unknown")
    rows = load_all(db, uid)
    if running(rows):
        raise ValueError("running")
    payload = {"id": _key(cat_id, today), "cat": cat_id, "outcome": outcome, "design": design, "start": today.isoformat(), "status": "running", "done": [], "skipped": []}
    doc_store.put(db, uid, KIND, payload["id"], payload)
    for old in rows[MAX_KEEP - 1:]:
        doc_store.delete(db, uid, KIND, str(old["id"]))
    return payload


def mark_day(db: Any, uid: str, exp_id: str, day: date, did: bool) -> dict[str, Any]:
    """Say whether the habit was done on a day of a running test. Raises LookupError for a test that is not this person's or not running."""
    exp = doc_store.get(db, uid, KIND, exp_id[:60])
    if not exp or exp.get("cat") not in CATALOGUE or exp.get("status") != "running":
        raise LookupError("experiment")
    if part_of(exp, day) != "B":
        raise ValueError("day")
    iso = day.isoformat()
    exp["done"] = sorted((set(exp.get("done") or []) | {iso}) if did else (set(exp.get("done") or []) - {iso}))
    exp["skipped"] = sorted((set(exp.get("skipped") or []) - {iso}) if did else (set(exp.get("skipped") or []) | {iso}))
    doc_store.put(db, uid, KIND, exp["id"], exp)
    return exp


def stop(db: Any, uid: str, exp_id: str, now: datetime | None = None) -> dict[str, Any]:
    exp = doc_store.get(db, uid, KIND, exp_id[:60])
    if not exp or exp.get("cat") not in CATALOGUE or exp.get("status") != "running":
        raise LookupError("experiment")
    exp.update(status="stopped", stopped_at=(now or datetime.now(timezone.utc)).isoformat())
    doc_store.put(db, uid, KIND, exp["id"], exp)
    return exp


def finish_due(db: Any, uid: str, series: dict[str, dict[date, float | None]], today: date, now: datetime | None = None) -> dict[str, Any] | None:
    """Analyse a running test whose last day (and its outcome) has passed and store the result. Returns it, or None when nothing finished."""
    exp = running(load_all(db, uid))
    if not exp or not is_over(exp, today):
        return None
    exp.update(status="finished", finished_at=(now or datetime.now(timezone.utc)).isoformat(), result=analyse(exp, series))
    doc_store.put(db, uid, KIND, exp["id"], exp)
    return exp


def public(exp: dict[str, Any], today: date | None = None) -> dict[str, Any]:
    """What the app shows: no raw days beyond today's state, only words, counts and the stored result."""
    cat = CATALOGUE[exp["cat"]]
    start_day = date.fromisoformat(exp["start"])
    out: dict[str, Any] = {"id": exp["id"], "cat": exp["cat"], "title": cat["title"], "status": exp["status"], "design": exp["design"], "start": exp["start"],
                           "end": last_day(exp).isoformat(), "measures": OUTCOME_NAME[exp["outcome"]], "ask": cat["ask"]}
    if exp["status"] == "running" and today is not None:
        part = part_of(exp, today)
        out.update(part=part, day=(today - start_day).days + 1, of=len(DESIGNS[exp["design"]]) * BASELINE_DAYS,
                   today_answer=("did" if today.isoformat() in (exp.get("done") or []) else "skipped" if today.isoformat() in (exp.get("skipped") or []) else None))
    if exp.get("result"):
        out["result"] = {"text": exp["result"]["text"], "clear": bool(exp["result"].get("clear")), "thin": bool(exp["result"].get("thin"))}
    return out


def catalogue_view(series: dict[str, dict[date, float | None]], today: date, goal: str | None, blocked: frozenset[str]) -> list[dict[str, Any]]:
    """Every test with whether it can be started now and, if not, a plain reason. Used by the Patterns page."""
    out = []
    for cat_id, cat in CATALOGUE.items():
        outcome = fits(cat_id, series, today, None, blocked)   # the person may start any test that has enough to compare, whatever their goal
        reason = None
        if cat.get("blocked_by") in blocked:
            reason = "Your care team may have given you a fluid plan, so Bubbles does not offer this one."
        elif outcome is None:
            names = " or ".join(OUTCOME_NAME[o] for o in cat["outcomes"])
            reason = f"Needs {names} logged on about 14 of the last 28 days to have something to compare."
        out.append({"cat": cat_id, "title": cat["title"], "why": cat["why"], "how": cat["how"], "measures": OUTCOME_NAME[outcome or cat["outcomes"][0]], "outcome": outcome,
                    "can_start": outcome is not None, "reason": reason, "suggested": outcome is not None and fits(cat_id, series, today, goal, blocked) is not None})
    return out


def series_for(db: Any, uid: str, off: int, days: int = 60) -> dict[str, dict[date, float | None]]:
    """The person's logged series plus the headache-day series the water test measures (days with something logged and no headache count as zero)."""
    import association_loader
    series = association_loader.load_series(db, uid, days, off)
    series["headache"] = association_loader.headache_days(db, uid, days, off, series)
    return series
