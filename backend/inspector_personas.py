"""Synthetic people for the daily inspector (plan 9.1). Generated, never real: every person has 90 days of logs and a KNOWN truth.

Planted people say which items must appear; noise people have nothing planted (random, day-to-day autocorrelated series), so any link or change the
inspector reports for them is false. No model, no database, no real health record.

Production code, not only a test helper: the nightly false-insight canary (``inspector_canary``) and the admin Insight lab (``admin_lab``) run these same people
through the real ``inspector.candidates``.
"""
from __future__ import annotations

import random
from datetime import date, timedelta

import inspector
import association_insights as ai
import inbox_rank as rank

TODAY = date(2026, 11, 30)
DAYS = 90
# series -> (mean, spread, lowest, highest)
SPEC = {"sleep_hours": (7.0, 0.8, 3, 11), "sleep_quality": (6.0, 1.5, 1, 10), "mood": (6.0, 1.2, 1, 10), "activity_minutes": (30.0, 15.0, 0, 200),
        "hydration_ml": (1800.0, 400.0, 0, 6000), "symptom_severity": (4.0, 1.5, 1, 10), "calories": (1900.0, 300.0, 0, 5000),
        "resting_hr": (68.0, 5.0, 40, 120), "screen_hours": (4.0, 1.5, 0, 16), "eye_comfort": (3.5, 0.8, 1, 5),
        # Phase I2: tea or coffee, alcohol and steps. They are drawn from their own random stream so the people of the first phase stay exactly as they were.
        "caffeine_drinks": (2.0, 1.0, 0, 8), "alcohol_drinks": (0.5, 0.8, 0, 6), "steps": (6000.0, 2500.0, 0, 30000)}
LATER = frozenset({"caffeine_drinks", "alcohol_drinks", "steps"})


def _walk(rng: random.Random, phi: float, n: int = DAYS) -> list[float]:
    """Unit-spread noise whose days follow each other with strength ``phi``."""
    out, x = [], 0.0
    for _ in range(n):
        x = phi * x + rng.gauss(0, 1) * (1 - phi * phi) ** 0.5
        out.append(x)
    return out


def _days(n: int = DAYS) -> list[date]:
    return [TODAY - timedelta(days=n - 1 - i) for i in range(n)]


def _series(rng: random.Random, phi: float, names: tuple[str, ...] | None = None, logged: float = 0.85) -> dict[str, dict[date, float]]:
    """Each series is logged on about 85% of days; a day that was not logged is missing, never zero."""
    out: dict[str, dict[date, float]] = {}
    later = random.Random(hash(rng.getstate()[1][:4]))
    for name, (mu, sd, lo, hi) in SPEC.items():
        if names is not None and name not in names:
            continue
        r = later if name in LATER else rng
        noise = _walk(r, phi)
        out[name] = {d: round(max(lo, min(hi, mu + sd * z)), 2) for d, z in zip(_days(), noise) if r.random() < logged}
    return out


def _plant_sleep_mood(series: dict, rng: random.Random, strength: float) -> None:
    mu, sd = SPEC["sleep_hours"][:2]
    for d, h in series["sleep_hours"].items():
        series["mood"][d] = round(max(1, min(10, 6.0 + strength * 1.2 * (h - mu) / sd + rng.gauss(0, 0.7))), 2)


def planted(seed: int) -> list[dict]:
    """About 44 people with a known truth: ``expect`` is the list of item refs that must be in today's inbox, ``first`` the kind that must lead."""
    rng = random.Random(seed)
    people: list[dict] = []

    def add(name: str, series: dict, symptoms: dict, expect: list[str], first: str | None = None, **extra) -> None:
        people.append({"name": name, "series": series, "symptoms": symptoms, "expect": expect, "first": first, **extra})

    for i in range(8):   # a real sleep and mood link
        s = _series(rng, 0.2)
        _plant_sleep_mood(s, rng, 0.8 + 0.05 * i)
        add(f"sleep_mood_link_{i}", s, {}, ["link:sleep_hours->mood"])
    for i in range(10):   # sleep drops on day 80
        s = _series(rng, 0.2)
        for d in list(s["sleep_hours"]):
            if (TODAY - d).days <= 9:
                s["sleep_hours"][d] = round(s["sleep_hours"][d] - 2.6, 2)
        # the inspector looks every day: it must catch the drop within ten days of the first short night, so it is looked for on each of the last seven days
        add(f"sleep_drop_{i}", s, {}, ["baseline:sleep_hours:low"], catch_days=[TODAY - timedelta(days=k) for k in range(7)])
    for i in range(6):   # the same symptom on 4 of the last 7 days
        s = _series(rng, 0.2)
        days = {TODAY - timedelta(days=k) for k in rng.sample(range(7), 4)}
        add(f"symptom_{i}", s, {"headache": days}, ["care:symptom:headache"], first="care")
    for i in range(6):   # a series the person usually logs goes quiet
        s = _series(rng, 0.2)
        s["hydration_ml"] = {d: v for d, v in s["hydration_ml"].items() if (TODAY - d).days >= 5}
        add(f"gap_{i}", s, {}, ["gap:hydration_ml"])
    for i in range(6):   # a female profile whose mood follows the luteal phase of a 28-day cycle
        s = _series(rng, 0.2)
        luteal = {d: 1.0 if (d.toordinal() % 28) >= 14 else 0.0 for d in _days()}
        s["luteal"] = luteal
        for d in list(s["mood"]):
            s["mood"][d] = round(max(1, min(10, 6.6 - 2.0 * luteal[d] + rng.gauss(0, 0.6))), 2)
        add(f"cycle_mood_{i}", s, {}, ["link:luteal->mood"], sensitive=True)
    for i in range(4):   # a male profile with Quit on: Quit arrives in a later phase, so today nothing about it may appear
        add(f"male_quit_{i}", _series(rng, 0.2), {}, [], quit=True)
    for i in range(4):   # everything at once: the day must stay within its budget, and the care item leads
        s = _series(rng, 0.2)
        _plant_sleep_mood(s, rng, 0.9)
        s["hydration_ml"] = {d: v for d, v in s["hydration_ml"].items() if (TODAY - d).days >= 5}
        days = {TODAY - timedelta(days=k) for k in (0, 2, 3, 5)}
        add(f"everything_{i}", s, {"dizzy spells": days}, ["care:symptom:dizzy spells"], first="care")
    return people


def noise(seed: int, per_level: int, levels: tuple[float, ...] = (0.0, 0.3, 0.6)) -> list[dict]:
    """People with nothing planted. ``phi`` is how strongly one day follows the last: independent, a little, a lot."""
    out = []
    for phi in levels:
        rng = random.Random(seed * 1000 + int(phi * 10))
        for i in range(per_level):
            out.append({"name": f"noise_{phi}_{i}", "series": _series(rng, phi), "phi": phi})
    return out


def until(series: dict, day: date) -> dict:
    """What the inspector would have seen on an earlier day: nothing logged after it."""
    return {k: {d: v for d, v in s.items() if d <= day} for k, s in series.items()}


def analyse(person: dict, day: date = TODAY) -> dict:
    """The slow step (the association engine over 90 days), done once per person: what ``run`` needs to be called again with other settings."""
    series = until(person["series"], day)
    result = ai.analyze(series)
    return {"series": series, "symptoms": {k: {d for d in v if d <= day} for k, v in (person.get("symptoms") or {}).items()}, "result": result,
            "ids": {i["id"] for i in result["insights"]}}


def run(person: dict, prefs: dict | None = None, *, hold: bool = False, day: date = TODAY, gate: float | None = None, limit: int = rank.MAX_ITEMS,
        analysed: dict | None = None, paused: bool = False) -> tuple[list[dict], list[dict]]:
    """(every candidate, the day's chosen items) for one synthetic person on ``day``. The same pure steps the inspector runs.
    ``gate`` and ``limit`` stand in for the link gate and the number of items a day; ``paused`` drops what the console has paused."""
    a = analysed or analyse(person, day)
    cands = inspector.candidates(a["series"], a["symptoms"], day, full=True, result=a["result"], ledger={}, active_ids=a["ids"], gate=gate)
    if paused:
        import admin_wording
        cands = admin_wording.filter_paused(cands)
    return cands, rank.select(prefs or rank.default_prefs(), cands, day, hold=hold, limit=limit)
