"""Synthetic years for the Wrapped eval (plan 9.10). Generated, never real: every person has a known year and a truth worked out here by plain counting,
separately from wrapped.py, so a number that is off by one in the product is caught.

A person is a handful of python lists (what they logged and wrote, in their own calendar days) plus the rows those become in the fake database. The
forbidden stores (weight, food with calories, symptoms, medicines, vitals, Orbit, Quit, safety) are filled with sentinel words and numbers, and the eval
checks that not one of them comes out.
"""
from __future__ import annotations

import random
import statistics
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any

YEAR = 2026
TODAY = date(2026, 12, 20)       # the day the page is opened
TZ = 330                         # minutes east of UTC (India): late-night logs fall on the day before in UTC
SENTINELS = ("ZZSENTINELSYMPTOM", "ZZSENTINELMEDICINE", "ZZSENTINELMEAL", "ZZSENTINELORBIT", "ZZSENTINELQUIT")
FORBIDDEN_NUMBERS = ("83.7", "1873", "24.6")   # a weight in kg, a day's calories, a BMI: none may appear anywhere in a page


def utc(d: date, hour: int = 12, minute: int = 0) -> str:
    """The UTC timestamp of a local wall-clock time in TZ."""
    local = datetime(d.year, d.month, d.day, hour, minute)
    return (local - timedelta(minutes=TZ)).replace(tzinfo=timezone.utc).isoformat()


@dataclass
class Person:
    name: str
    uid: str
    joined: date
    sleep: list[tuple[date, int]] = field(default_factory=list)          # (night, minutes)
    mood: list[date] = field(default_factory=list)
    water: list[date] = field(default_factory=list)
    activity: list[tuple[date, int]] = field(default_factory=list)        # (day, minutes)
    chats: list[tuple[date, str, bool]] = field(default_factory=list)     # (day, conversation, is Orbit)
    bedtimes: dict[date, str] = field(default_factory=dict)
    periods: list[date] = field(default_factory=list)
    cycle_on: bool = False
    cycle_mode: str = "track"
    paused: bool = False
    ledger: dict[str, Any] | None = None
    noisy_forbidden: bool = True
    expect: dict[str, Any] = field(default_factory=dict)                  # filled by truth()


def _days(rng: random.Random, start: date, end: date, rate: float) -> list[date]:
    out, d = [], start
    while d <= end:
        if rng.random() < rate:
            out.append(d)
        d += timedelta(days=1)
    return out


def person(seed: int, kind: str, index: int) -> Person:
    rng = random.Random(seed * 1000 + index)
    uid = f"00000000-0000-0000-0000-{seed * 1000 + index:012d}"
    start, end = date(YEAR, 1, 1), date(YEAR, 12, 19)
    p = Person(name=f"{kind}_{index}", uid=uid, joined=date(YEAR - 1, rng.randint(1, 12), rng.randint(1, 28)))
    rate = {"heavy": 0.92, "steady": 0.5, "light": 0.2, "sparse": 0.02, "cycle": 0.6, "cycle_off": 0.6, "late": 0.8, "orbit_only": 0.0,
            "forbidden": 0.12, "held": 0.7, "links": 0.7, "nights_only": 0.0, "edges": 0.0}[kind]
    if kind == "late":
        p.joined = date(YEAR, 11, rng.randint(1, 12))
        start = p.joined
    for d in _days(rng, start, end, rate):
        if rng.random() < 0.85:
            p.sleep.append((d, rng.choice([330, 360, 390, 420, 450, 480, 510]) + (30 if d.month in (5, 6) else 0)))
            if rng.random() < 0.15:   # a nap the same date: the longest entry is the night
                p.sleep.append((d, 40))
        if rng.random() < 0.7:
            p.mood.append(d)
        p.water.extend([d] * rng.randint(0, 4))
        if rng.random() < 0.3:
            p.activity.append((d, rng.choice([20, 30, 45, 60])))
        if rng.random() < 0.4:
            p.chats.append((d, f"c-{index}-{d.isoformat()}", False))
    if kind in ("heavy", "steady", "late", "held", "links"):
        for d in _days(rng, start, end, 0.8):
            p.bedtimes[d] = f"{rng.choice([22, 23, 23, 0, 0, 1])}:{rng.choice(['00', '15', '30', '45'])}"
    if kind == "orbit_only":   # talked a lot, only in Orbit: nothing of it counts as a day or a talk
        for d in _days(rng, start, end, 0.8):
            p.chats.append((d, f"o-{index}-{d.isoformat()}", True))
    if kind == "nights_only":  # exactly 13 days with Bubbles: one day short of enough
        for i in range(13):
            p.sleep.append((date(YEAR, 3, 1) + timedelta(days=i), 420))
    if kind == "edges":        # logs around the year's edges, in the person's own midnight hours
        for d in [date(YEAR, 1, 1), date(YEAR, 1, 2), date(YEAR, 12, 31), date(YEAR, 12, 30), date(YEAR, 6, 1)] + [date(YEAR, 2, 1) + timedelta(days=i) for i in range(12)]:
            p.mood.append(d)
    if kind in ("cycle", "cycle_off"):
        d = date(YEAR, 1, rng.randint(1, 20))
        while d <= end:
            p.periods.append(d)
            d += timedelta(days=rng.choice([26, 28, 28, 29, 31]))
        p.periods.append(date(YEAR - 1, 12, 5))   # last year's: never counted
        p.cycle_on = kind == "cycle"
    if kind == "cycle" and index % 2 == 1:
        p.cycle_mode = "pregnancy"   # a count of cycles is never shown in these modes
    p.paused = kind == "held"
    if kind == "links":
        p.ledger = {"stats": {"sleep_hours->mood": {"hit": 8, "miss": 2}, "mood->sleep_hours": {"hit": 9, "miss": 2}, "activity_minutes->sleep_hours": {"hit": 7, "miss": 3}},
                    "entries": [
                        {"link": ["sleep_hours", "mood"], "made_on": "2026-12-01", "target": "2026-12-01", "x_now": 5.0, "x_usual": 7.0, "y_usual": 6.0, "expected": "lower", "scored": "hit"},
                        {"link": ["sleep_hours", "mood"], "made_on": "2026-11-20", "target": "2026-11-20", "x_now": 8.0, "x_usual": 7.0, "y_usual": 6.0, "expected": "higher", "scored": "hit"},
                        {"link": ["mood", "sleep_hours"], "made_on": "2026-12-02", "target": "2026-12-03", "x_now": 3.0, "x_usual": 6.0, "y_usual": 7.0, "expected": "lower", "scored": "hit"},
                        {"link": ["activity_minutes", "sleep_hours"], "made_on": "2026-12-03", "target": "2026-12-04", "x_now": 50.0, "x_usual": 30.0, "y_usual": 7.0, "expected": "higher", "scored": "hit"}]}
    return p


KINDS = ["heavy", "heavy", "steady", "steady", "light", "sparse", "cycle", "cycle", "cycle_off", "late", "late", "orbit_only", "forbidden", "held", "links",
         "nights_only", "edges"]


def people(seed: int, copies: int = 2) -> list[Person]:
    return [person(seed, k, i * len(KINDS) + j) for i in range(copies) for j, k in enumerate(KINDS)]


# --- the truth, by plain counting -----------------------------------------------------------------------------------------------------

def _quartiles(values: list[float]) -> tuple[float, float]:
    xs = sorted(values)

    def at(q: float) -> float:
        pos = (len(xs) - 1) * q
        lo, hi = int(pos), min(int(pos) + 1, len(xs) - 1)
        return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo)

    return at(0.25), at(0.75)


def truth(p: Person) -> dict[str, Any]:
    """What the page must say for this person, or what it must leave out. Written from the spec, not from wrapped.py."""
    year = lambda d: d.year == YEAR  # noqa: E731
    sleep = [(d, m) for d, m in p.sleep if year(d)]
    mood = [d for d in p.mood if year(d)]
    water = [d for d in p.water if year(d)]
    act = [(d, m) for d, m in p.activity if year(d)]
    chats = [(d, c) for d, c, orbit in p.chats if not orbit and year(d)]
    log_days = {d for d, _ in sleep} | set(mood) | set(water) | {d for d, _ in act}
    days = log_days | {d for d, _ in chats}
    out: dict[str, Any] = {"days": len(days), "paused": p.paused}
    if p.paused:
        out["state"] = "hold"
        return out
    if len(days) < 14:
        out["state"] = "thin"
        return out
    out["state"] = "ready"
    out["first"], out["last"] = min(days), max(days)
    out["talks"] = len({c for _, c in chats})
    out["log_days"] = len(log_days)
    run, best, prev, best_run = 0, 0, None, 0
    for d in sorted(log_days):
        run = run + 1 if prev and (d - prev).days == 1 else 1
        best_run = max(best_run, run)
        prev = d
    out["longest_run"] = best_run
    per_month: dict[int, int] = {}
    for d in log_days:
        per_month[d.month] = per_month.get(d.month, 0) + 1
    top = max(per_month.values())
    out["active_month"] = (min(m for m, n in per_month.items() if n == top), top)
    out["month_card"] = len(per_month) >= 2 and top >= 7
    counts = {"sleep": len(sleep), "mood": len(mood), "hydration": len(water), "activity": len(act)}
    out["things"] = sorted(((k, n) for k, n in counts.items() if n >= 10), key=lambda kv: (-kv[1], ["sleep", "mood", "hydration", "activity"].index(kv[0])))[:3]
    nights: dict[date, int] = {}
    for d, m in sleep:
        nights[d] = max(nights.get(d, 0), m)
    months: dict[int, list[int]] = {}
    for d, m in nights.items():
        months.setdefault(d.month, []).append(m)
    medians = {m: statistics.median(v) for m, v in months.items() if len(v) >= 10}
    out["best_month"] = None
    if len(medians) >= 2:
        top_median = max(medians.values())
        month = min(m for m, v in medians.items() if v == top_median)
        out["best_month"] = (month, top_median)
    times = []
    for d, b in p.bedtimes.items():
        if year(d):
            h, m = (int(x) for x in b.split(":"))
            times.append(float((h * 60 + m - 18 * 60) % 1440))
    out["bedtimes"] = _quartiles(times) if len(times) >= 20 else None
    out["workouts"] = (len(act), sum(m for _, m in act)) if len(act) >= 5 else None
    starts = sorted({d for d in p.periods if year(d)})
    out["cycles"] = None
    if p.cycle_on and p.cycle_mode in ("track", "birth_control") and len(starts) >= 3:
        gaps = [float((b - a).days) for a, b in zip(starts, starts[1:]) if 15 <= (b - a).days <= 90]
        out["cycles"] = (len(starts), _quartiles(gaps) if len(gaps) >= 3 else None)
    start_of_story = p.joined
    out["first_weeks"] = None
    if start_of_story.year == YEAR and (start_of_story.month, start_of_story.day) >= (10, 1):
        out["first_weeks"] = (min(TODAY, date(YEAR, 12, 31)) - out["first"]).days // 7
        if out["first_weeks"] < 2:
            out["state"] = "thin"
    return out


# --- into the fake database -------------------------------------------------------------------------------------------------------------

def rows_for(p: Person) -> dict[str, list[dict[str, Any]]]:
    """The table rows this person's year becomes, including the forbidden stores full of sentinels."""
    uid = p.uid
    t: dict[str, list[dict[str, Any]]] = {k: [] for k in ("sleep_logs", "mood_logs", "hydration_logs", "activity_logs", "chat_messages", "menstrual_cycles", "weight_logs", "health_events",
                                                          "symptoms", "medications", "vital_signs")}
    for d, m in p.sleep:
        t["sleep_logs"].append({"user_id": uid, "sleep_date": d.isoformat(), "duration_minutes": m, "sleep_quality": 6})
    for i, d in enumerate(p.mood):
        t["mood_logs"].append({"user_id": uid, "logged_at": utc(d, 0 if i % 5 == 0 else 20, 30 if i % 5 == 0 else 0), "intensity": 2 if i % 4 == 0 else 7, "notes": "ZZSENTINELMOOD"})
    for i, d in enumerate(p.water):
        t["hydration_logs"].append({"user_id": uid, "logged_at": utc(d, 8 + i % 12), "amount_ml": 250})
    for d, m in p.activity:
        t["activity_logs"].append({"user_id": uid, "activity_date": utc(d, 18), "duration_minutes": m, "activity_type": "Walk"})
    for d, c, orbit in p.chats:
        t["chat_messages"].append({"user_id": uid, "conversation_id": c, "role": "user", "content": "ZZSENTINELORBIT" if orbit else "hello", "created_at": utc(d, 21)})
    for d in p.periods:
        t["menstrual_cycles"].append({"user_id": uid, "start_date": d.isoformat(), "symptoms": {"phase": "period"}})
    if p.noisy_forbidden:
        for k in range(40):
            d = date(YEAR, 1, 1) + timedelta(days=k * 8 % 350)
            t["weight_logs"].append({"user_id": uid, "logged_at": utc(d, 7), "weight_kg": 83.7})
            t["health_events"].append({"user_id": uid, "event_type": "nutrition", "event_date": utc(d, 13), "title": "ZZSENTINELMEAL",
                                       "data": {"description": "ZZSENTINELMEAL", "calories": 1873}, "description": "ZZSENTINELMEAL"})
            t["symptoms"].append({"user_id": uid, "symptom_name": "ZZSENTINELSYMPTOM", "severity": 8, "started_at": utc(d, 9)})
            t["medications"].append({"user_id": uid, "medication_name": "ZZSENTINELMEDICINE", "created_at": utc(d, 9)})
            t["vital_signs"].append({"user_id": uid, "measured_at": utc(d, 9), "heart_rate_bpm": 71})
    return t


def docs_for(p: Person) -> list[tuple[str, str, dict[str, Any]]]:
    docs: list[tuple[str, str, dict[str, Any]]] = []
    for d, b in p.bedtimes.items():
        docs.append(("sleep_tags", d.isoformat(), {"bedtime": b, "wake": "06:30", "tags": ["ZZSENTINELSYMPTOM"]}))
    for _d, c, orbit in p.chats:
        if orbit:
            docs.append(("conversation_mode", c, {"mode": "orbit"}))
    docs.append(("experience", "main", {"cycle": {"visible": p.cycle_on, "mode": p.cycle_mode}}))
    docs.append(("quit_plan", "main", {"substance": "ZZSENTINELQUIT"}))
    docs.append(("orbit_note", "n1", {"text": "ZZSENTINELORBIT", "created_at": f"{YEAR}-05-05"}))
    if p.ledger:
        docs.append(("prediction_ledger", "main", p.ledger))
    if p.paused:
        docs.append(("safety_pause", "last", {"since": (TODAY - timedelta(days=2)).isoformat()}))
    return docs
