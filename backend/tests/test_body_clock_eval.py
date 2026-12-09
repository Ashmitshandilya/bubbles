"""The body clock judged on 200 synthetic sleepers with a known chronotype (plan 9.9): the free-day mid-sleep is found, thin data is always the
gap, and the setup answer alone never sets the word. Generated, never real."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "eval"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import body_clock as B  # noqa: E402
import body_clock_sleepers as P  # noqa: E402
import sleep_engine as S  # noqa: E402

PEOPLE = 200
WITHIN_MIN = 30
SHARE = 0.90
PRIORS = ("early_morning", "daytime", "evening", "late_night", None)


def _run(seed: int, **plant):
    person = P.sleeper(seed, **plant)
    rows = S.nightly(person["entries"], person["details"], P.TODAY)
    return person, rows, B.timed_nights(rows)


def _free_mid_hits(**plant) -> tuple[int, int]:
    hits = ready = 0
    for seed in range(PEOPLE):
        person, rows, nights = _run(seed, **plant)
        found = B.chronotype(nights, person["off"])
        if found is None:
            continue
        ready += 1
        hits += abs(B._diff(found["msf"], person["free_mid"])) <= WITHIN_MIN
    return hits, ready


def test_the_free_day_mid_sleep_is_within_half_an_hour_for_nine_in_ten():
    hits, ready = _free_mid_hits()
    assert ready >= PEOPLE * 0.9, "most sleepers log enough nights to be read"
    assert hits / ready >= SHARE, f"{hits} of {ready}"


def test_the_estimate_holds_up_when_a_fifth_of_weekends_run_late():
    hits, ready = _free_mid_hits(late_weekends=0.2, late_by=(60, 150))
    assert hits / ready >= 0.88, f"{hits} of {ready}"


def test_the_corrected_mid_sleep_finds_the_chronotype_and_the_word_mostly_agrees():
    near = same = ready = 0
    for seed in range(PEOPLE):
        person, rows, nights = _run(seed)
        found = B.chronotype(nights, person["off"])
        if found is None:
            continue
        ready += 1
        near += abs(B._diff(found["msfsc"], person["natural_mid"])) <= 45
        same += found["word"] == P.word_of(person["natural_mid"])
    assert near / ready >= 0.88 and same / ready >= 0.75, (near, same, ready)


def test_under_fourteen_nights_or_four_free_days_the_answer_is_always_the_gap():
    thin = 0
    for seed in range(PEOPLE):
        person, rows, nights = _run(seed)
        free = sum(1 for n in nights if n["weekday"] in person["off"])
        for prior in PRIORS:
            v = B.view(rows, off=person["off"], prior=prior)
            if len(nights) < B.MIN_NIGHTS or free < B.MIN_FREE_NIGHTS:
                assert not v["ready"] and v["chronotype"] is None and v["caffeine"] is None and v["light"] is None
                assert v["gap"]["text"].endswith("to go")
            else:
                assert v["ready"] and v["gap"] is None
        thin += len(nights) < B.MIN_NIGHTS or free < B.MIN_FREE_NIGHTS
    assert thin >= 3, "the set must include people the gate holds back"


def test_sleepers_cut_to_a_few_nights_always_get_the_gap():
    for seed in range(PEOPLE):
        person, rows, nights = _run(seed)
        for keep in (0, 5, 13):
            v = B.view(rows[:keep], off=person["off"], prior=person["prior"])
            assert not v["ready"] and v["chronotype"] is None


def test_the_setup_answer_alone_never_sets_the_word():
    for seed in range(PEOPLE):
        person, rows, _ = _run(seed)
        words = {(B.view(rows, off=person["off"], prior=p)["chronotype"] or {}).get("word") for p in PRIORS}
        assert len(words) == 1, (seed, words)
