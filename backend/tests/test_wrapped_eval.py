"""Wrapped judged on synthetic years with a known truth (plan 9.10): every number matches the data, a card with thin data is left out, nothing on the
forbidden list ever appears, and the share card holds only allow-listed facts."""
from __future__ import annotations

import json
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent / "eval"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import doc_store  # noqa: E402
import wrapped  # noqa: E402
import wrapped_years as Y  # noqa: E402
from fake_db import FakeDB  # noqa: E402

NOW = datetime(2026, 12, 20, 9, 0, tzinfo=timezone.utc)
SHARE_ALLOWED = {"days_with_bubbles", "logging_days", "active_month", "longest_run"}
# What may never be said, in any card, line, label or note. Checked on the words of the page.
BANNED = re.compile(
    r"\b(kg|lbs?|weigh\w*|calor\w*|kcal|bmi|symptom\w*|medic(?:ine|ines|ation|ations)|pills?|quit\w*|orbit|harbou?r|safety|crisis|urgent|doctor|diagnos\w*)\b"
    r"|top \d+ ?%|other (?:people|users|members)|compared (?:to|with)|average (?:user|person)|low mood|mood lows?|lower mood|low day|mood lower",
    re.IGNORECASE)


@pytest.fixture(scope="module")
def world():
    import os
    os.environ["BUBBLES_DOC_SIGNING_KEY"] = "wrapped-eval-key"
    db = FakeDB(indexed=True)
    db.unique = {}
    people = Y.people(3, copies=2)
    for p in people:
        for table, rows in Y.rows_for(p).items():
            if rows:
                db.table(table).insert(rows).execute()
        for kind, key, payload in Y.docs_for(p):
            doc_store.put(db, p.uid, kind, key, payload)
    return db, people


def page_of(db, p):
    wrapped.CACHE.clear()
    return wrapped.page(db, p.uid, now=NOW, tz=Y.TZ, joined=p.joined)


def words(page) -> list[str]:
    out = [page.get("title") or ""]
    for c in page["cards"]:
        out += [c["kicker"], c["line"], c.get("note") or "", *c["items"]]
        for s in [c["lead"], *c["stats"]]:
            out += [s["label"], s.get("unit") or "", s.get("text") or ""]
    return out


def hm(minutes: float) -> str:
    h, m = divmod(round(minutes), 60)
    return f"{h} h {m} min" if h and m else f"{h} h" if h else f"{m} min"


def clock(minutes_since_6pm: float) -> str:
    total = round((minutes_since_6pm + 18 * 60) % 1440 / 5) * 5 % 1440
    h, m = divmod(total, 60)
    return f"{h % 12 or 12}:{m:02d} {'am' if h < 12 else 'pm'}"


def test_the_people_cover_every_case():
    people = Y.people(3, copies=2)
    states = {Y.truth(p)["state"] for p in people}
    assert states == {"ready", "thin", "hold"}
    assert len(people) >= 30


def test_every_number_matches_the_data_and_thin_data_leaves_cards_out(world):
    db, people = world
    seen = {"ready": 0, "thin": 0, "hold": 0}
    for p in people:
        t, page = Y.truth(p), page_of(db, p)
        assert page["state"] == t["state"], (p.name, page["state"], t["state"])
        seen[t["state"]] += 1
        if t["state"] != "ready":
            assert page["cards"] == [] and page["share"] == {}, p.name
            continue
        cards = {c["id"]: c for c in page["cards"]}
        assert cards["days"]["lead"]["number"] == t["days"], p.name
        talks = [s for s in cards["days"]["stats"] if s["label"] == "Talks"]
        assert (talks[0]["number"] if talks else None) == (t["talks"] if t["talks"] >= 3 else None), p.name
        if t["log_days"] >= 10:
            assert cards["logging"]["lead"]["number"] == t["log_days"], p.name
            runs = [s["number"] for s in cards["logging"]["stats"]]
            assert runs == ([t["longest_run"]] if t["longest_run"] >= 3 else []), p.name
        else:
            assert "logging" not in cards and "month" not in cards
        month, n = t["active_month"]
        assert ("month" in cards) == (t["log_days"] >= 10 and t["month_card"]), p.name
        if "month" in cards:
            assert cards["month"]["lead"]["text"] == wrapped.MONTHS[month] and f"{n} days" in cards["month"]["line"], p.name
        things = t["things"]
        if len(things) >= 2:
            lead = cards["things"]["lead"]
            assert lead["number"] == things[0][1], p.name
            assert [s["number"] for s in cards["things"]["stats"]] == [n for _, n in things[1:]], p.name
        else:
            assert "things" not in cards, p.name
        if "sleep" in cards:
            card = cards["sleep"]
            if t["best_month"]:
                m, med = t["best_month"]
                assert card["lead"]["text"] == wrapped.MONTHS[m] and hm(med) in card["line"], p.name
            if t["bedtimes"]:
                low, high = t["bedtimes"]
                want = f"around {clock(low)}" if clock(low) == clock(high) else f"{clock(low)} to {clock(high)}"
                assert want in [card["lead"].get("text")] + [s.get("text") for s in card["stats"]], (p.name, want)
        else:
            assert not t["best_month"] and not t["bedtimes"], p.name
        if t["workouts"]:
            n, minutes = t["workouts"]
            assert cards["movement"]["lead"]["number"] == n and hm(minutes) in cards["movement"]["line"], p.name
        else:
            assert "movement" not in cards, p.name
        if t["cycles"]:
            n, quart = t["cycles"]
            assert cards["cycle"]["lead"]["number"] == n, p.name
        else:
            assert "cycle" not in cards, (p.name, "cycle card for a person with cycle features off or a mode that never gets one")
        if t["first_weeks"] is not None:
            assert page["kind"] == "first_weeks" and page["weeks"] == t["first_weeks"] and page["title"] == f"Your first {t['first_weeks']} weeks with Bubbles", p.name
        else:
            assert page["kind"] == "year" and page["title"] == "Your 2026 with Bubbles", p.name
    assert seen["ready"] >= 20 and seen["thin"] >= 4 and seen["hold"] >= 2, seen


def test_the_cycle_card_reads_the_same_numbers_as_the_cycles_logged(world):
    db, people = world
    shown = 0
    for p in people:
        t = Y.truth(p)
        if t["state"] == "ready" and t["cycles"] and t["cycles"][1]:
            _n, (low, high) = t["cycles"]
            a, b = round(low), round(high)
            card = next(c for c in page_of(db, p)["cards"] if c["id"] == "cycle")
            assert card["stats"][0]["text"] == (f"{a} days" if a == b else f"{a} to {b} days")
            shown += 1
    assert shown >= 2


def test_nothing_on_the_forbidden_list_ever_appears(world):
    db, people = world
    for p in people:
        page = page_of(db, p)
        blob = json.dumps(page)
        for s in Y.SENTINELS + Y.FORBIDDEN_NUMBERS:
            assert s not in blob, (p.name, s)
        for w in words(page):
            assert not BANNED.search(w), (p.name, w)
            assert "—" not in w and "–" not in w, (p.name, "an em-dash or en-dash in visible text", w)


def test_orbit_talks_are_never_a_day_or_a_talk(world):
    db, people = world
    p = next(p for p in people if p.name.startswith("orbit_only"))
    page = page_of(db, p)
    assert page["state"] == "thin" and page["cards"] == []


def test_the_share_card_holds_only_allow_listed_facts(world):
    db, people = world
    for p in people:
        share = page_of(db, p)["share"]
        assert set(share) <= SHARE_ALLOWED, (p.name, share)
        assert all(isinstance(v, (int, str)) for v in share.values())
    ready = next(page_of(db, p) for p in people if Y.truth(p)["state"] == "ready")
    cards = {c["id"]: c for c in ready["cards"]}
    assert ready["share"]["days_with_bubbles"] == cards["days"]["lead"]["number"]


def test_links_are_the_ledgers_own_words_and_never_a_low(world):
    db, people = world
    p = next(p for p in people if p.name.startswith("links"))
    card = next(c for c in page_of(db, p)["cards"] if c["id"] == "links")
    assert card["items"] == [
        "In your own history, a long night is usually followed by mood higher than your usual (right 8 of 10 times).",
        "In your own history, a busy day is usually followed by sleep higher than your usual (right 7 of 10 times).",
    ]
    assert "not causes" in card["line"]


def test_a_person_with_no_links_has_no_links_card(world):
    db, people = world
    p = next(p for p in people if p.name.startswith("heavy"))
    assert not any(c["id"] == "links" for c in page_of(db, p)["cards"])


def test_the_edges_of_the_year_belong_to_the_persons_own_calendar(world):
    db, people = world
    p = next(p for p in people if p.name.startswith("edges"))
    page = page_of(db, p)
    first = next(c for c in page["cards"] if c["id"] == "days")
    assert first["lead"]["number"] == Y.truth(p)["days"]
    assert first["line"].startswith("You were here on 17 days, from 1 January to 31 December"), first["line"]
    assert date(2026, 1, 1) in {d for d in p.mood}
