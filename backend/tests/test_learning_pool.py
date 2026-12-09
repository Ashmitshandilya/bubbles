"""Learning across people (plan Phase L, layer 2): the pooled inbox prior, its privacy floor and the simulated lift (9.7)."""
from __future__ import annotations

import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "eval"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402

import inbox_rank as rank  # noqa: E402
import learning_pool as P  # noqa: E402
import learning_sim as S  # noqa: E402


@pytest.fixture(autouse=True)
def _fresh_pool():
    P.clear()
    yield
    P.clear()


def person(kind: str, useful: int, dismissed: int) -> dict:
    return {"interest": {f"kind:{kind}": {"useful": useful, "dismissed": dismissed}}}


def test_nothing_pooled_keeps_the_flat_prior():
    P.clear()
    assert P.prior("walk") == (1.0, 1.0)


def test_a_kind_below_the_minimum_of_people_is_never_pooled():
    people = [person("walk", 3, 0) for _ in range(P.MIN_PEOPLE - 1)]
    assert P.build(people) == {}


def test_a_kind_with_enough_people_is_pooled_as_counts_only():
    pool = P.build([person("walk", 3, 1) for _ in range(P.MIN_PEOPLE)])
    assert pool == {"kind:walk": {"useful": 3 * P.MIN_PEOPLE, "dismissed": 1 * P.MIN_PEOPLE}}
    assert set(pool["kind:walk"]) == {"useful", "dismissed"}


def test_one_very_active_person_is_capped():
    heavy = person("walk", 500, 500)
    pool = P.build([heavy] + [person("walk", 1, 0) for _ in range(P.MIN_PEOPLE - 1)])
    assert pool["kind:walk"]["useful"] <= P.CAP_PER_PERSON + (P.MIN_PEOPLE - 1)


def test_prior_is_the_population_mean_with_a_fixed_weight():
    P.refresh([person("walk", 9, 1) for _ in range(P.MIN_PEOPLE)])
    a, b = P.prior("walk")
    assert round(a + b, 6) == P.PRIOR_STRENGTH
    assert a / (a + b) > 0.8
    P.clear()


def test_a_person_leaving_drops_out_on_the_next_refresh():
    others = [person("walk", 0, 4) for _ in range(P.MIN_PEOPLE)]
    leaver = person("walk", 40, 0)
    with_leaver = P.refresh(others + [leaver])
    without = P.refresh(others)
    assert with_leaver != without
    assert without == P.build(others)
    P.clear()


def test_one_person_cannot_change_another_except_through_a_pool_of_twenty_or_more():
    b = rank.default_prefs()
    rank.feedback(b, {"ref": "x", "kind": "walk", "area": "move", "value": 0.5, "confidence": 0.8}, "useful", date(2026, 1, 1))
    small = [person("walk", 5, 0) for _ in range(P.MIN_PEOPLE - 2)]
    P.refresh(small)
    before = rank.interest(b, "walk", "move")
    P.refresh(small + [person("walk", 50, 0)])          # one more person, still below the minimum of 20
    assert rank.interest(b, "walk", "move") == before
    P.clear()


def test_the_inbox_uses_the_population_prior_for_a_new_person():
    new = rank.default_prefs()
    flat = rank.interest(new, "walk", None)
    P.refresh([person("walk", 9, 1) for _ in range(P.MIN_PEOPLE)])
    assert rank.interest(new, "walk", None) > flat
    P.clear()


def test_own_answers_outweigh_the_population_prior_after_a_few_items():
    P.refresh([person("walk", 9, 1) for _ in range(P.MIN_PEOPLE)])
    mine = rank.default_prefs()
    for _ in range(8):
        mine["interest"]["kind:walk"] = {"useful": 0, "dismissed": 8}
    assert rank.interest(mine, "walk", None) < rank.interest(rank.default_prefs(), "walk", None)
    P.clear()


def test_simulated_people_learn_early_and_never_get_worse_by_day_30():
    seeds = (1, 7, 11, 23, 42)
    early_lift, day30_lift = [], []
    for seed in seeds:
        flat = S.run(300, 60, learning=False, seed=seed)
        learn = S.run(300, 60, learning=True, seed=seed)
        early_lift.append(sum(learn["daily"][:10]) / 10 - sum(flat["daily"][:10]) / 10)
        day30_lift.append(learn["rate_day30"] - flat["rate_day30"])
    assert sum(early_lift) / len(early_lift) >= 0.03, early_lift
    assert min(day30_lift) >= -0.01, day30_lift


def test_a_question_skipped_twice_is_not_asked_again_for_thirty_days():
    q = {"ref": "context:2026-12-01", "kind": "question", "area": "mind", "value": 0.3, "confidence": 0.7, "quiet_days": 1, "ask": None}
    prefs = rank.default_prefs()
    rank.feedback(prefs, q, "later", date(2026, 12, 1))
    rank.feedback(prefs, {**q, "ref": "context:2026-12-02"}, "later", date(2026, 12, 2))
    later = {**q, "ref": "context:2026-12-20"}
    assert not rank.eligible(prefs, later, date(2026, 12, 20), False)
    assert rank.eligible(prefs, later, date(2027, 1, 5), False)


def test_one_skip_does_not_block_a_question():
    q = {"ref": "context:2026-12-01", "kind": "question", "area": "mind", "value": 0.3, "confidence": 0.7, "quiet_days": 1, "ask": None}
    prefs = rank.default_prefs()
    rank.feedback(prefs, q, "later", date(2026, 12, 1))
    assert rank.eligible(prefs, {**q, "ref": "context:2026-12-09"}, date(2026, 12, 9), False)
