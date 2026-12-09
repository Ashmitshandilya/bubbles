"""Synthetic sleepers for the body clock (plan 9.9). Generated, never real: every sleeper has a KNOWN chronotype and 60 days of nights.

What is planted, so the estimate can be judged against it:
  * ``natural_mid``: the middle of their sleep when nothing forces them (the chronotype), and ``need``: how long they sleep when free;
  * work days end with an alarm, so the night is cut short; free days repay about half of that debt by sleeping on, which pushes the free-day
    mid-sleep later than ``natural_mid`` by half the extra (the effect the sleep-debt correction exists to take off);
  * some weekends are irregular (a late night, 15% of free nights by 45 to 120 minutes), a share of nights are not logged, a few are logged with a duration only (no times);
  * some people have other days off than Saturday and Sunday.
"""
from __future__ import annotations

import random
from datetime import date, timedelta

TODAY = date(2026, 12, 3)   # a Thursday
DAYS = 60


def _t(minutes: float) -> str:
    m = int(round(minutes)) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def sleeper(seed: int, late_weekends: float = 0.15, late_by: tuple[int, int] = (45, 120)) -> dict:
    rng = random.Random(seed)
    natural_mid = min(450, max(60, rng.gauss(4.25 * 60, 75)))      # minutes after midnight, 01:00 to 07:30
    need = rng.uniform(6.5, 9.0) * 60
    off = [5, 6] if rng.random() < 0.85 else rng.choice([[4, 5], [1, 2], [6, 0], [5]])
    alarm_length = rng.uniform(5.5, 7.5) * 60                      # work nights are this long on average
    logged = rng.uniform(0.35, 0.95)                               # how many nights get logged: some sleepers log very little
    debt = max(0.0, need - alarm_length)
    extra = 0.5 * debt
    entries, details = [], {}
    for i in range(DAYS):
        day = TODAY - timedelta(days=DAYS - 1 - i)
        free = day.weekday() in off
        if free:
            onset = natural_mid - need / 2 + rng.gauss(0, 25)
            if rng.random() < late_weekends:
                onset += rng.uniform(*late_by)                     # an irregular weekend: a late night
            length = need + extra + rng.gauss(0, 25)
        else:
            onset = natural_mid - need / 2 - rng.uniform(0, 45) + rng.gauss(0, 25)
            length = max(180.0, alarm_length + rng.gauss(0, 30))
        if rng.random() > logged:
            continue
        iso = day.isoformat()
        entries.append({"date": iso, "duration": round(length / 60, 2)})
        if rng.random() > 0.1:   # about one night in ten is logged as hours only
            details[iso] = {"bedtime": _t(onset), "wake": _t(onset + length)}
    return {"seed": seed, "natural_mid": natural_mid, "need": need, "off": off,
            "free_mid": natural_mid + extra / 2,                   # where their free-day sleep really sits, catch-up sleep included
            "entries": entries, "details": details, "prior": rng.choice(["early_morning", "daytime", "evening", "late_night", None])}


def word_of(mid: float) -> str:
    rel = (mid - 15 * 60) % 1440 + 15 * 60
    return "early" if rel < 1440 + 180 else "late" if rel >= 1440 + 300 else "between"
