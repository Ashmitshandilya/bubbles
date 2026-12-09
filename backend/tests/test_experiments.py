"""Small tests on yourself (plan 5.6 and 9.4): the numbers are honest about how often a chance difference is called clear, only days the person did the
habit count, a day with no outcome is left out and never read as zero, nothing is medical, and one test runs at a time."""
from __future__ import annotations

import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import doc_store  # noqa: E402
import experiments as X  # noqa: E402
from fake_db import FakeDB  # noqa: E402

U1, U2 = "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"
TODAY = date(2026, 12, 9)
NOW = datetime(2026, 12, 9, 19, 0, tzinfo=timezone.utc)


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "experiment-test-key")
    return FakeDB({"t1": U1, "t2": U2})


def _series(name: str, first: date, values: list[float | None]) -> dict[str, dict[date, float | None]]:
    return {name: {first + timedelta(days=i): v for i, v in enumerate(values)}}


def _logged(name: str, today: date, days: int = 28, value: float = 7.0) -> dict[str, dict[date, float | None]]:
    return {name: {today - timedelta(days=k): value + (k % 3) * 0.1 for k in range(days)}}


# --- the numbers (9.4: the interval holds the truth about as often as it says) ------------------------------------------------------------------

def _noise_series(rng: random.Random, n: int, phi: float) -> list[float]:
    x, out = 0.0, []
    for _ in range(n):
        x = phi * x + rng.gauss(0, 1) * (1 - phi * phi) ** 0.5
        out.append(x)
    return out


@pytest.mark.parametrize("phi", [0.0, 0.3])
def test_a_test_with_no_real_effect_is_called_clear_only_rarely(phi):
    """No habit effect is planted: the interval should hold zero about 95% of the time, so a "clear" answer is rare. Calibrated by simulation."""
    rng = random.Random(41 + int(phi * 10))
    wrong, runs = 0, 120
    for _ in range(runs):
        z = _noise_series(rng, 14, phi)
        r = X.compare(z[:7], z[7:], "mean", reps=300, seed=rng.randrange(10**6))
        wrong += r["clear"]
    assert wrong / runs <= 0.10, (phi, wrong, runs)


def test_a_real_effect_is_found_most_of_the_time():
    rng = random.Random(5)
    found, runs = 0, 60
    for _ in range(runs):
        z = _noise_series(rng, 14, 0.2)
        off, on = z[:7], [v + 2.2 for v in z[7:]]
        found += X.compare(off, on, "mean", reps=300, seed=rng.randrange(10**6))["clear"]
    assert found / runs >= 0.6, (found, runs)


def test_the_interval_holds_the_truth_about_as_often_as_it_says():
    """A planted difference of 1.0: how often the 95% interval holds it (coverage), measured over many simulated tests."""
    rng = random.Random(77)
    hold, runs = 0, 150
    for _ in range(runs):
        z = _noise_series(rng, 14, 0.2)
        r = X.compare(z[:7], [v + 1.0 for v in z[7:]], "mean", reps=300, seed=rng.randrange(10**6))
        hold += r["lo"] <= 1.0 <= r["hi"]
    assert 0.90 <= hold / runs <= 1.0, hold / runs


def test_compare_is_deterministic_and_the_difference_is_in_the_right_direction():
    off, on = [5.0, 6.0, 5.0, 6.0, 5.5, 5.0, 6.0], [7.0, 8.0, 7.5, 8.0, 7.0, 8.0, 7.5]
    a, b = X.compare(off, on, "median"), X.compare(off, on, "median")
    assert a == b and a["diff"] > 0 and a["clear"] and a["lo"] > 0


# --- only done days count, and a day with no outcome is left out -------------------------------------------------------------------------------

def _exp(cat="screens_off", outcome="sleep_hours", design="ab", start=date(2026, 11, 20), done=()):
    return {"id": f"{cat}:{start.isoformat()}", "cat": cat, "outcome": outcome, "design": design, "start": start.isoformat(), "status": "running",
            "done": [d.isoformat() for d in done], "skipped": []}


def test_only_days_the_person_did_the_habit_count_and_missing_outcomes_are_left_out():
    start = date(2026, 11, 20)
    # sleep is logged the morning after (lag 1): outcome for exposure day d is on d + 1
    values = {start + timedelta(days=i): 7.0 for i in range(1, 8)}                # the nights of the first week
    values.update({start + timedelta(days=i): 8.5 for i in range(8, 15)})         # the nights of the second week
    del values[start + timedelta(days=3)]                                          # one night not logged
    del values[start + timedelta(days=10)]                                         # one night of the habit week not logged
    done = [start + timedelta(days=i) for i in range(7, 13)]                       # habit done on 6 of the 7 days
    exp = _exp(done=done)
    off, on = X.outcome_values(exp, {"sleep_hours": values})
    assert len(off) == 6                                                           # 7 nights minus the missing one, never read as zero
    assert all(v == 7.0 for v in off) and all(v == 8.5 for v in on)
    assert len(on) == 5                                                            # 6 days done, one of them has no outcome logged
    assert 0.0 not in off + on


def test_a_day_with_the_habit_that_was_not_answered_is_not_a_no():
    start = date(2026, 11, 20)
    values = {start + timedelta(days=i): 8.0 for i in range(1, 15)}
    off, on = X.outcome_values(_exp(done=[]), {"sleep_hours": values})
    assert len(off) == 7 and on == []                                              # nothing answered: nothing counted for the habit, and no "no" guessed


def test_too_few_logged_days_say_so_instead_of_a_result():
    start = date(2026, 11, 20)
    exp = _exp(done=[start + timedelta(days=7)])
    res = X.analyse(exp, {"sleep_hours": {start + timedelta(days=i): 7.0 for i in range(1, 15)}})
    assert res["thin"] and not res["clear"] and "not enough logged days" in res["text"]


def test_no_clear_difference_is_said_plainly_and_never_as_failure():
    rng = random.Random(3)
    start = date(2026, 11, 20)
    z = _noise_series(rng, 14, 0.0)
    values = {start + timedelta(days=i + 1): 7.0 + 0.3 * z[i] for i in range(14)}
    exp = _exp(done=[start + timedelta(days=i) for i in range(7, 14)])
    res = X.analyse(exp, {"sleep_hours": values})
    assert not res["clear"] and X.NO_DIFFERENCE in res["text"]
    for bad in ("fail", "unsuccessful", "did not work", "wrong"):
        assert bad not in res["text"].lower()


def test_a_clear_result_is_in_words_with_the_numbers_and_never_a_cause():
    start = date(2026, 11, 20)
    values = {start + timedelta(days=i + 1): (6.0 if i < 7 else 8.0) + 0.1 * (i % 3) for i in range(14)}
    exp = _exp(done=[start + timedelta(days=i) for i in range(7, 14)])
    res = X.analyse(exp, {"sleep_hours": values})
    assert res["clear"] and X.NOT_PROOF in res["text"] and "more sleep" in res["text"]
    for bad in ("caused", "because", "proves", "cure", "treat", "diagnos"):
        assert bad not in res["text"].lower()


def test_the_headache_result_says_what_a_missing_symptom_log_means():
    """The four-week version repeats the test, which is what makes a share of days firm enough to call clear."""
    start = date(2026, 11, 1)
    heads = {start + timedelta(days=i): (1.0 if (i % 7) in (0, 1, 3, 4) and (i // 7) in (0, 2) else 0.0) for i in range(28)}
    exp = _exp(cat="water_by_noon", outcome="headache", design="abab", start=start,
               done=[start + timedelta(days=i) for i in list(range(7, 14)) + list(range(21, 28))])
    res = X.analyse(exp, {"headache": heads})
    assert res["clear"] and X.CAVEAT["share"] in res["text"] and "fewer" in res["text"]


# --- nothing medical, the person's circumstances, and one at a time ---------------------------------------------------------------------------

def test_the_catalogue_holds_habits_only():
    assert len(X.CATALOGUE) >= 5
    for cat_id, cat in X.CATALOGUE.items():
        text = " ".join(str(cat[k]).lower() for k in ("title", "why", "how", "ask", "subject"))
        assert not any(w in text for w in X.FORBIDDEN), (cat_id, text)
        assert "—" not in text
        assert set(cat["outcomes"]) <= set(X.MEASURE)


def test_every_sentence_a_test_can_say_is_plain_and_safe():
    exp = _exp(cat="screens_off", outcome="sleep_hours")
    for cat_id, cat in X.CATALOGUE.items():
        outcome = cat["outcomes"][0]
        for clear, diff, spread in ((True, 1.2, 0.5), (True, -0.2, 1.5), (False, 0.0, 1.0)):
            e = {**exp, "cat": cat_id, "outcome": outcome}
            text = X.sentence(e, {"clear": clear, "diff": diff, "spread": spread, "n_on": 6, "n_off": 7, "on": 0.2, "off": 0.5})
            assert "—" not in text and "--" not in text
            assert not any(w in text.lower() for w in ("diagnos", "treat", "cure", "medicine", "dose", "normal"))
        assert X.sentence(e, {"thin": True, "clear": False}).startswith("There were not enough")


def test_the_water_test_is_never_offered_to_someone_with_a_fluid_plan():
    today = TODAY
    series = {**_logged("sleep_hours", today), "headache": {today - timedelta(days=k): (1.0 if k % 5 == 0 else 0.0) for k in range(28)}}
    assert X.fits("water_by_noon", series, today, None) == "headache"
    assert X.fits("water_by_noon", series, today, None, frozenset({"fluid_restricted"})) is None
    assert X.proposal(series, today, "understand_symptoms", frozenset({"fluid_restricted"})) is None
    view = {v["cat"]: v for v in X.catalogue_view(series, today, None, frozenset({"fluid_restricted"}))}
    assert not view["water_by_noon"]["can_start"] and "fluid plan" in view["water_by_noon"]["reason"]


def test_a_test_needs_enough_history_and_a_matching_goal():
    today = TODAY
    assert X.proposal({}, today, None) is None                                                  # nothing logged: nothing proposed
    thin = _logged("sleep_hours", today, days=10)
    assert X.fits("screens_off", thin, today, None) is None                                      # 10 of 28 days is not enough
    enough = _logged("sleep_hours", today, days=20)
    assert X.fits("screens_off", enough, today, None) == "sleep_hours"
    assert X.fits("screens_off", enough, today, "fitness_weight") is None                        # a goal that does not fit
    assert X.fits("screens_off", enough, today, "just_exploring") == "sleep_hours"
    assert X.proposal(enough, today, None, skip=frozenset({"screens_off", "no_caffeine_after_2", "wind_down"})) is None   # what was declined is skipped


def test_the_water_test_needs_headaches_to_change():
    today = TODAY
    calm = {"headache": {today - timedelta(days=k): 0.0 for k in range(28)}}
    assert X.fits("water_by_noon", calm, today, None) is None


def test_one_test_runs_at_a_time_and_each_one_is_the_persons_own(db):
    exp = X.start(db, U1, "screens_off", "sleep_hours", "ab", TODAY)
    with pytest.raises(ValueError, match="running"):
        X.start(db, U1, "wind_down", "sleep_hours", "ab", TODAY)
    assert X.start(db, U2, "wind_down", "sleep_hours", "ab", TODAY)["cat"] == "wind_down"        # someone else's test does not count
    with pytest.raises(LookupError):
        X.stop(db, U2, exp["id"])                                                                # and cannot be stopped by them
    with pytest.raises(ValueError, match="unknown"):
        X.start(db, U1, "take_a_pill", "sleep_hours", "ab", TODAY)
    with pytest.raises(ValueError, match="unknown"):
        X.start(db, U1, "screens_off", "headache", "ab", TODAY)                                  # an outcome that does not belong to the test


def test_stopping_leaves_nothing_but_the_fact_it_was_stopped(db):
    exp = X.start(db, U1, "screens_off", "sleep_hours", "ab", TODAY)
    X.mark_day(db, U1, exp["id"], TODAY + timedelta(days=8), True)
    X.stop(db, U1, exp["id"], NOW)
    stored = doc_store.get(db, U1, X.KIND, exp["id"])
    assert stored["status"] == "stopped" and "result" not in stored
    assert X.running(X.load_all(db, U1)) is None
    assert X.start(db, U1, "wind_down", "sleep_hours", "ab", TODAY)                              # a new one can start


def test_only_the_habit_days_can_be_marked_and_a_mark_can_be_changed(db):
    exp = X.start(db, U1, "screens_off", "sleep_hours", "ab", TODAY)
    with pytest.raises(ValueError, match="day"):
        X.mark_day(db, U1, exp["id"], TODAY + timedelta(days=2), True)                           # a day of the as-usual week
    day = TODAY + timedelta(days=8)
    assert X.mark_day(db, U1, exp["id"], day, True)["done"] == [day.isoformat()]
    changed = X.mark_day(db, U1, exp["id"], day, False)
    assert changed["done"] == [] and changed["skipped"] == [day.isoformat()]


def test_a_finished_test_is_analysed_once_the_last_outcome_could_be_logged(db):
    start = TODAY - timedelta(days=15)
    exp = X.start(db, U1, "screens_off", "sleep_hours", "ab", start)
    for i in range(7, 14):
        X.mark_day(db, U1, exp["id"], start + timedelta(days=i), True)
    values = {start + timedelta(days=i + 1): (6.0 if i < 7 else 8.0) + 0.1 * (i % 3) for i in range(14)}
    series = {"sleep_hours": values}
    assert X.finish_due(db, U1, series, start + timedelta(days=13), NOW) is None                  # the last day is not over yet
    done = X.finish_due(db, U1, series, TODAY, NOW)
    assert done["status"] == "finished" and done["result"]["clear"]
    assert X.finish_due(db, U1, series, TODAY, NOW) is None                                       # once
    pub = X.public(done)
    assert set(pub["result"]) == {"text", "clear", "thin"} and "done" not in pub


def test_the_four_week_version_repeats_the_two_parts(db):
    exp = _exp(design="abab", start=date(2026, 11, 1))
    parts = [X.part_of(exp, date(2026, 11, 1) + timedelta(days=i)) for i in range(0, 28, 7)]
    assert parts == ["A", "B", "A", "B"] and X.last_day(exp) == date(2026, 11, 28)
    assert X.part_of(exp, date(2026, 11, 29)) is None


def test_old_experiments_are_trimmed_and_unknown_documents_are_ignored(db):
    for i in range(X.MAX_KEEP + 3):
        day = date(2026, 1, 1) + timedelta(days=30 * i)
        X.start(db, U1, "wind_down", "sleep_hours", "ab", day)
        X.stop(db, U1, X._key("wind_down", day))
    assert len(X.load_all(db, U1)) <= X.MAX_KEEP
    doc_store.put(db, U1, X.KIND, "zzz", {"id": "zzz", "cat": "take_a_pill", "design": "ab", "outcome": "mood", "start": "2026-01-01", "status": "running"})
    assert all(r["cat"] in X.CATALOGUE for r in X.load_all(db, U1))
