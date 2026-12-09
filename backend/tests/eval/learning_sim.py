"""Simulated people for the learning-from-use eval (plan 9.7).

Each simulated person has hidden preferences: how likely they are to find each kind of nudge useful. The population has a mean for each kind, and
people differ around it. Every day the real inbox ranker (``inbox_rank.select``) chooses one item out of one candidate per kind, the person
answers useful or not, and the real ``inbox_rank.feedback`` records the answer. The nightly ``learning_pool.refresh`` (the same call the batch makes)
runs at the end of each day in the learning arm and never in the baseline arm.

Nothing here reads health values: the candidates are the fixed kinds used by the inbox, and the answers are simulated.
"""
from __future__ import annotations

import random
from datetime import date, timedelta
from typing import Any

import inbox_rank as rank
import learning_pool

KINDS = ("walk", "water", "wind_down", "stretch", "rest_day", "meal_plan", "check_in", "sleep_routine")
AREA = {"walk": "move", "water": "food", "wind_down": "sleep", "stretch": "move", "rest_day": "sleep", "meal_plan": "food", "check_in": "mind", "sleep_routine": "sleep"}


def population_means(rng: random.Random) -> dict[str, float]:
    return {k: rng.uniform(0.2, 0.8) for k in KINDS}


def person_probs(rng: random.Random, means: dict[str, float], concentration: float = 4.0) -> dict[str, float]:
    """Each person's chance of finding each kind useful: a Beta around the population mean."""
    return {k: rng.betavariate(max(1e-3, m * concentration), max(1e-3, (1 - m) * concentration)) for k, m in means.items()}


def _candidates(day: date) -> list[dict[str, Any]]:
    return [{"ref": f"sim:{k}:{day.isoformat()}", "kind": k, "area": AREA[k], "value": 0.5, "confidence": 0.8, "quiet_days": 1,
             "sim_kind": k, "text": k, "ask": None} for k in KINDS]


def run(people: int, days: int, *, learning: bool, seed: int = 7, start: date = date(2026, 1, 1)) -> dict[str, Any]:
    """Useful rate per day across the whole population. Returns {"daily": [...], "rate_day30": float}."""
    rng = random.Random(seed)
    means = population_means(rng)
    probs = [person_probs(rng, means) for _ in range(people)]
    prefs = [rank.default_prefs() for _ in range(people)]
    learning_pool.clear()
    daily: list[float] = []
    for d in range(days):
        today = start + timedelta(days=d)
        useful = 0
        for i in range(people):
            picked = rank.select(prefs[i], _candidates(today), today, limit=1)
            for item in picked:
                answer = "useful" if rng.random() < probs[i][item["sim_kind"]] else "fewer"
                useful += answer == "useful"
                rank.feedback(prefs[i], item, answer, today)
        daily.append(useful / people)
        if learning:
            learning_pool.refresh(prefs)
    learning_pool.clear()
    return {"daily": daily, "rate_day30": sum(daily[23:30]) / 7}
