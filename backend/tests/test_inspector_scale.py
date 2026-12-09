"""The daily look for many people (plan 5.11): 2,000 synthetic people on the fake database, batches until everyone is done.

Asserts that every person is looked at exactly once, that memory stays flat from one batch to the next, that one broken person does not stop the
others, that the circuit breaker trips at its threshold, and that the batch stays inside its limits. Reading the logs is stubbed with an in-memory
table (the reads themselves are covered in test_inspector.py): this test is about batching, ordering, failure and cost per person.
"""
from __future__ import annotations

import gc
import sys
import tracemalloc
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import association_loader  # noqa: E402
import doc_store  # noqa: E402
import inbox_rank as rank  # noqa: E402
import inspector  # noqa: E402
import reviews  # noqa: E402
import ops_telemetry  # noqa: E402
from fake_db import FakeDB  # noqa: E402

PEOPLE = 2000
NOW = datetime.now(timezone.utc).replace(hour=19, minute=0, second=0, microsecond=0)
TODAY = NOW.date()


def uid_of(i: int) -> str:
    return f"00000000-0000-0000-0000-{i:012d}"


@pytest.fixture(autouse=True)
def _no_reviews_here(monkeypatch):
    """These tests are about the first phase's inbox and run on whatever day it is today: the weekly review and monthly letter (tested in test_loop.py with
    fixed dates) would add a card on some weekdays and not on others."""
    monkeypatch.setattr(reviews, "week_due", lambda *a, **k: False)
    monkeypatch.setattr(reviews, "month_due", lambda *a, **k: False)


@pytest.fixture()
def crowd(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "scale-test-key")
    db = FakeDB({}, indexed=True)
    logs: dict[str, dict] = {}
    for i in range(PEOPLE):
        uid = uid_of(i)
        prefs = {**rank.default_prefs(), "last_open": TODAY.isoformat(), "tz": 0}
        doc_store.put(db, uid, inspector.PREFS, "me", prefs)
        if i % 10 == 0:   # one person in ten has gone quiet on something they usually log: an item to write
            logs[uid] = {"hydration_ml": {TODAY - timedelta(days=k): 500.0 for k in range(5, 25)}}

    def load_series(_db, uid, days=90, tz=None):
        return dict(logs.get(uid, {}))

    def load_some(_db, uid, names, days=60, tz=None):
        return {k: v for k, v in logs.get(uid, {}).items() if k in names}, TODAY

    monkeypatch.setattr(association_loader, "load_series", load_series)
    monkeypatch.setattr(association_loader, "load_some", load_some)
    monkeypatch.setattr(inspector, "symptom_days", lambda *a, **k: {})
    monkeypatch.setattr(association_loader, "compute", lambda db, uid, days, tz, with_sources=False, series=None: {"insights": [], "notices": []})
    monkeypatch.setattr(inspector.prediction_api, "run", lambda db, uid: {})
    return db


def looks(monkeypatch):
    """Which people were looked at, how many times (counted where the work is done)."""
    seen: Counter = Counter()
    real = inspector.inspect

    def spy(db, uid, **kw):
        out = real(db, uid, **kw)
        if not out.get("skipped"):
            seen[uid] += 1
        return out
    monkeypatch.setattr(inspector, "inspect", spy)
    return seen


def test_two_thousand_people_each_looked_at_exactly_once_in_resumable_batches(crowd, monkeypatch):
    seen = looks(monkeypatch)
    totals = Counter()
    calls = 0
    while True:
        out = inspector.run_batch(crowd, NOW, batch=450, budget_s=600.0)
        calls += 1
        totals.update({k: out[k] for k in ("inspected", "failed", "items", "skipped")})
        assert out["people"] == PEOPLE and out["inspected"] <= 450 and set(out) >= {"duration_ms", "tripped", "partial"}
        if not out["partial"]:
            break
        assert calls < 20
    assert calls == 5 and totals["inspected"] == PEOPLE and totals["failed"] == 0 and totals["items"] == PEOPLE // 10
    assert len(seen) == PEOPLE and set(seen.values()) == {1}                       # nobody starved, nobody done twice
    again = inspector.run_batch(crowd, NOW, batch=450, budget_s=600.0)             # a later run the same day changes nothing
    assert again["inspected"] == 0 and again["skipped"] == PEOPLE and sum(seen.values()) == PEOPLE
    run = doc_store.get(crowd, uid_of(0), inspector.RUN, "last")
    assert run["day"] == TODAY.isoformat() and len(run["ids"]) == 1


def test_memory_stays_flat_from_one_batch_to_the_next(crowd):
    gc.collect()
    tracemalloc.start()
    peaks = []
    try:
        for _ in range(4):
            tracemalloc.reset_peak()
            before = tracemalloc.get_traced_memory()[0]
            out = inspector.run_batch(crowd, NOW, batch=300, budget_s=600.0)
            gc.collect()
            peaks.append((tracemalloc.get_traced_memory()[1] - before, tracemalloc.get_traced_memory()[0] - before, out["inspected"]))
    finally:
        tracemalloc.stop()
    assert [p[2] for p in peaks] == [300] * 4
    first, rest = peaks[0][0], [p[0] for p in peaks[1:]]
    assert max(rest) < first * 1.5 + 2_000_000, peaks                              # a later batch needs no more working memory than the first
    assert len(association_loader._cache) <= 2000 and not inspector._running


def test_one_broken_person_does_not_stop_the_others_and_is_tried_again_next_run(crowd, monkeypatch):
    broken = uid_of(7)
    real = inspector.symptom_days

    def maybe(db, uid, off, today):
        if uid == broken:
            raise RuntimeError("bad data")
        return real(db, uid, off, today)
    monkeypatch.setattr(inspector, "symptom_days", maybe)
    ops_telemetry.reset_for_tests()
    out = inspector.run_batch(crowd, NOW, batch=PEOPLE, budget_s=600.0)
    assert out["failed"] == 1 and out["inspected"] == PEOPLE - 1 and not out["tripped"]
    assert doc_store.get(crowd, broken, inspector.RUN, "last") is None and inspector.read(crowd, broken, TODAY.isoformat()) == []   # they see no inbox
    assert doc_store.get(crowd, uid_of(8), inspector.RUN, "last")["day"] == TODAY.isoformat()
    kinds = [(e["kind"], e["data"]) for e in ops_telemetry.recent(0, 5000)]
    assert ("error", {"category": "inspector", "component": "inspector", "severity": "warning"}) in kinds
    batch = next(d for k, d in kinds if k == "inspector")
    assert batch["event"] == "batch" and batch["failed"] == 1 and batch["people"] == PEOPLE and "uid" not in str(kinds)
    monkeypatch.setattr(inspector, "symptom_days", real)                           # fixed: the next run picks them up, and only them
    again = inspector.run_batch(crowd, NOW, batch=PEOPLE, budget_s=600.0)
    assert again["inspected"] == 1 and again["failed"] == 0 and doc_store.get(crowd, broken, inspector.RUN, "last")


def test_the_circuit_breaker_stops_a_run_when_more_than_a_tenth_fail(crowd, monkeypatch):
    def always(*a, **k):
        raise RuntimeError("a bad deploy")
    monkeypatch.setattr(inspector, "symptom_days", always)
    out = inspector.run_batch(crowd, NOW, batch=PEOPLE, budget_s=600.0)
    assert out["tripped"] and out["partial"] and out["inspected"] == 0
    assert out["failed"] == inspector.BREAKER_MIN                                  # stopped at the earliest point the rate could be judged
    assert not any(doc_store.get(crowd, uid_of(i), inspector.RUN, "last") for i in range(PEOPLE))   # nothing was written for anyone

    calls = []
    real_inspect = inspector.inspect

    def one_in_five_fails(db, uid, **kw):
        calls.append(uid)
        if len(calls) % 5 == 0:
            raise RuntimeError("some data is bad")
        return real_inspect(db, uid, **kw)
    monkeypatch.setattr(inspector, "symptom_days", lambda *a, **k: {})
    monkeypatch.setattr(inspector, "inspect", one_in_five_fails)
    out = inspector.run_batch(crowd, NOW, batch=PEOPLE, budget_s=600.0)
    assert out["tripped"] and out["failed"] / (out["failed"] + out["inspected"]) > inspector.BREAKER_RATE
    assert out["inspected"] + out["failed"] < 60                                   # it stopped early, not after 2,000 people


def test_a_small_failure_rate_does_not_trip_it(crowd, monkeypatch):
    real_inspect = inspector.inspect
    calls = []

    def rare(db, uid, **kw):
        calls.append(uid)
        if len(calls) % 40 == 0:
            raise RuntimeError("one in forty")
        return real_inspect(db, uid, **kw)
    monkeypatch.setattr(inspector, "inspect", rare)
    out = inspector.run_batch(crowd, NOW, batch=400, budget_s=600.0)
    assert not out["tripped"] and out["failed"] == 10 and out["inspected"] == 390


def test_a_time_budget_stops_a_run_early_and_the_next_one_continues(crowd):
    ticks = {"t": 0.0}

    def clock():
        ticks["t"] += 0.05
        return ticks["t"]
    out = inspector.run_batch(crowd, NOW, batch=PEOPLE, budget_s=5.0, clock=clock)
    assert out["partial"] and 0 < out["inspected"] < PEOPLE
    rest = inspector.run_batch(crowd, NOW, batch=PEOPLE, budget_s=600.0)
    assert out["inspected"] + rest["inspected"] == PEOPLE and rest["skipped"] == out["inspected"]


def test_people_are_looked_at_only_when_it_is_their_time_and_only_if_they_are_active(crowd):
    morning = NOW.replace(hour=4)
    assert inspector.run_batch(crowd, morning, batch=PEOPLE, budget_s=600.0)["inspected"] == 0           # before the usual hour: nobody
    assert inspector.run_batch(crowd, NOW + timedelta(days=40), batch=PEOPLE, budget_s=600.0)["people"] == 0   # nobody opened the app for 40 days


def test_the_batch_answer_is_counts_only(crowd):
    out = inspector.run_batch(crowd, NOW, batch=50, budget_s=600.0)
    assert all(isinstance(v, (int, bool)) for v in out.values()) and "00000000" not in str(out)
    assert date.fromisoformat(TODAY.isoformat())
