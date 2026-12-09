"""Eval 9.12 (Phase Z): the calm and sleep pair goes through the same noise people as the inspector's eval 1 (a false link for fewer than 5%),
and a real effect planted in other people is found. Synthetic people only: no model, no database, no real health record."""
from __future__ import annotations

import random
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "eval"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import association_insights as ai  # noqa: E402
import inspector_personas as P  # noqa: E402

FALSE_LIMIT = 0.05
PEOPLE_PER_CASE = 48
PAIR = "calm_minutes->sleep_hours"


def calm_series(rng: random.Random, share: float, phi: float, first_day: int = 70) -> dict[date, float]:
    """Evening calm minutes from the day of the first session, 0 on an evening without one (the loader's rule). ``phi`` is how strongly one evening follows the last."""
    out: dict[date, float] = {}
    on = rng.random() < share
    for d in P._days():
        if (P.TODAY - d).days > first_day:
            continue
        if rng.random() > phi:
            on = rng.random() < share
        out[d] = float(rng.choice([5, 10, 15, 20, 30])) if on else 0.0
    return out


def people_with_nothing_planted() -> list[dict]:
    out = []
    for share in (0.3, 0.5, 0.7):
        for person in P.noise(11, PEOPLE_PER_CASE // 2, (0.0, 0.3, 0.6)):
            rng = random.Random(f"{share}{person['name']}")
            person["series"]["calm_minutes"] = calm_series(rng, share, rng.choice([0.0, 0.4, 0.8]))
            out.append(person)
    return out


def test_calm_time_with_nothing_planted_gives_a_false_link_for_fewer_than_one_in_twenty():
    people = people_with_nothing_planted()
    assert len(people) >= 200
    false = sum(any(i["id"] == PAIR for i in ai.analyze(p["series"])["insights"]) for p in people)
    assert false / len(people) < FALSE_LIMIT, (false, len(people))


def test_calm_time_never_reaches_the_inspector_for_people_with_nothing_planted():
    """The whole inspector, as eval 1 runs it, with the calm series included. Its own false-insight rate (about 5%, from the other links) is eval 1's to
    judge; what is judged here is that calm time never appears as a link or a change for these people."""
    people = people_with_nothing_planted()[:60]
    for person in people:
        assert not any("calm_minutes" in c["ref"] for c in P.run(person)[0]), person["name"]


def test_a_real_effect_is_found_for_most_people_and_says_it_is_not_a_cause():
    found = 0
    people = P.noise(5, 15, (0.0, 0.3))
    for person in people:
        rng = random.Random(person["name"])
        calm = calm_series(rng, 0.5, 0.4)
        person["series"]["calm_minutes"] = calm
        for d, minutes in calm.items():   # a longer calm evening goes with a longer night, +1 h at 20 minutes, against a night-to-night spread of 0.8 h
            nxt = d + timedelta(days=1)
            if nxt in person["series"]["sleep_hours"]:
                person["series"]["sleep_hours"][nxt] = round(person["series"]["sleep_hours"][nxt] + 0.05 * minutes, 2)
        hit = [i for i in ai.analyze(person["series"])["insights"] if i["id"] == PAIR]
        if hit:
            found += 1
            assert hit[0]["direction"] == "up" and "calm time" in hit[0]["text"] and "sleep longer" in hit[0]["text"]
            assert "an evening without any counts as none" in hit[0]["text"]
    assert found / len(people) >= 0.7, (found, len(people))


def test_the_link_wording_is_plain_and_never_says_it_helps():
    row = next(p for p in ai.PAIRS if p[0] == "calm_minutes")
    text = " ".join(row[3:])
    for word in ("helps", "improves", "causes", "because", "cure", "treat", "—", "--"):
        assert word not in text.lower(), word
