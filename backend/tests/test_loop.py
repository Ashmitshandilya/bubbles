"""Phase I2 end to end (plan 5.4 to 5.9 and 9.1 to 9.4): the one question a day and what it asks, the weekly review and monthly letter, tests on
yourself through the daily look, one-tap shortcuts and reminders that follow the person, the drafted note for a visit, what the look learns, and the
HTTP surface. Fake database, no model."""
from __future__ import annotations

import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import baselines  # noqa: E402
import care_draft  # noqa: E402
import doc_store  # noqa: E402
import experiments as X  # noqa: E402
import inbox_rank as rank  # noqa: E402
import inspector  # noqa: E402
import inspector_loop  # noqa: E402
import notifications  # noqa: E402
import person_model  # noqa: E402
import prediction_ledger as pl  # noqa: E402
import question_chooser as Q  # noqa: E402
import reviews  # noqa: E402
import routines  # noqa: E402
from fake_db import FakeDB  # noqa: E402
from health_logs import DOMAINS, save_domain  # noqa: E402
from test_chat_http_flow import H, USER, env  # noqa: E402,F401

U1, U2 = "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"
NOW = datetime.now(timezone.utc).replace(hour=19, minute=0, second=0, microsecond=0)
TODAY = NOW.date()
MONDAY = date(2026, 12, 7)          # a Monday: the week review looks back on 30 Nov to 6 Dec


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "loop-test-key")
    import consent
    consent._cache.clear()
    return FakeDB({"t1": U1, "t2": U2})


def log(db, uid, slug, day: date, hour=7, minute=30, **fields):
    save_domain(db, slug, DOMAINS[slug], uid, {**fields, "date": f"{day.isoformat()}T{hour:02d}:{minute:02d}:00+00:00"})


def daily(name: str, today: date, values: list[float | None], first_offset: int = 0) -> dict[str, dict[date, float | None]]:
    """{name: {day: value}} for the last len(values) days ending ``first_offset`` days before today (oldest first)."""
    n = len(values)
    return {name: {today - timedelta(days=n - 1 - i + first_offset): v for i, v in enumerate(values)}}


DIAGNOSIS = re.compile(r"diagnos|disease|disorder|syndrome|depress|abnormal|\bnormal\b|healthy|all clear|you are fine|nothing to worry|\bcure\b|treatment|medication|dose|dosage|prescri", re.I)
CHEERING = re.compile(r"keep it up|great job|well done|good news|you are doing (great|well)|streak|score", re.I)


def plain(text: str) -> None:
    assert "—" not in text and "--" not in text, text
    assert not DIAGNOSIS.search(text.replace("not a diagnosis", "")), text
    assert not CHEERING.search(text), text


# --- the question chooser (5.4) ----------------------------------------------------------------------------------------------------------

def _ledger_waiting(x="sleep_hours", y="mood", scored=5, target: date | None = None) -> dict:
    entries = [{"link": [x, y], "made_on": (TODAY - timedelta(days=30 + i)).isoformat(), "target": (TODAY - timedelta(days=30 + i)).isoformat(), "scored": "hit",
                "x_now": 5, "x_usual": 7, "y_usual": 6, "tie_band": 0.2, "expected": "lower"} for i in range(scored)]
    entries.append({"link": [x, y], "made_on": TODAY.isoformat(), "target": (target or TODAY).isoformat(), "scored": None, "x_now": 5, "x_usual": 7, "y_usual": 6,
                    "tie_band": 0.2, "expected": "lower"})
    return {"entries": entries, "stats": {pl.key(x, y): {"hit": scored, "miss": 0}}}


def test_a_guess_one_day_from_being_judged_asks_for_that_day():
    cands = Q.test_candidates(_ledger_waiting(), {"mood": {}, "sleep_hours": {}}, TODAY)
    assert len(cands) == 1
    c = cands[0]
    assert c["kind"] == "question" and c["closes_loop"] and c["value"] == Q.VALUE["closes_test"] and c["sensitive"]
    assert [o["id"] for o in c["ask"]["options"]][:5] == [f"face:{i}" for i in range(1, 6)] and c["ask"]["options"][-1]["id"] == "quiet"
    plain(c["text"])
    assert "judge one of its own guesses" in c["text"] and str(pl.MIN_SCORED) in c["why"]["evidence"]


def test_a_guess_already_judged_or_far_from_it_asks_nothing():
    assert Q.test_candidates(_ledger_waiting(scored=2), {}, TODAY) == []                       # too early: many more days are needed
    assert Q.test_candidates({"entries": [], "stats": {}}, {}, TODAY) == []
    answered = {"mood": {TODAY: 6.0}}
    assert Q.test_candidates(_ledger_waiting(), answered, TODAY) == []                         # the day is already logged: nothing to ask


def test_a_sleep_question_points_at_the_log_page_not_at_a_made_up_answer():
    c = Q.test_candidates(_ledger_waiting("mood", "sleep_hours", target=TODAY - timedelta(days=1)), {"sleep_hours": {}}, TODAY)[0]
    assert c["ask"]["options"][0] == {"id": "open", "label": "Log it now", "href": "/sleep?log=1"} and c["area"] == "sleep" and not c["sensitive"]


def _guess_series(sleep_low=True, mood_low=True):
    base_days = [TODAY - timedelta(days=k) for k in range(2, 30)]
    sleep = {d: 7.0 + 0.4 * ((d.toordinal() % 3) - 1) for d in base_days}
    mood = {d: 6.0 + 0.5 * ((d.toordinal() % 3) - 1) for d in base_days}
    yesterday = TODAY - timedelta(days=1)
    sleep[yesterday] = 4.0 if sleep_low else 7.0
    mood[yesterday] = 2.0 if mood_low else 6.0
    return {"sleep_hours": sleep, "mood": mood}


def test_a_rough_night_and_a_low_day_get_one_gentle_question_about_the_day():
    [c] = Q.guess_candidates(_guess_series(), set(), TODAY)
    assert c["ref"] == f"context:{(TODAY - timedelta(days=1)).isoformat()}" and c["kind"] == "question" and c["sensitive"]
    assert [o["id"] for o in c["ask"]["options"]] == ["ctx:busy", "ctx:travel", "ctx:late", "ctx:usual", "quiet"]
    plain(c["text"])
    assert "not a finding" in c["why"]["sure"] and "never saved as a health record" in c["why"]["note"]
    assert Q.guess_candidates(_guess_series(), {(TODAY - timedelta(days=1)).isoformat()}, TODAY) == []     # a day answered is not asked again
    assert Q.guess_candidates(_guess_series(sleep_low=False), set(), TODAY) == []                          # both must be well below usual
    assert Q.guess_candidates(_guess_series(mood_low=False), set(), TODAY) == []
    assert Q.guess_candidates({"sleep_hours": {}, "mood": {}}, set(), TODAY) == []                         # nothing known: nothing guessed


def test_a_question_about_something_the_person_does_not_use_is_dropped():
    assert Q.allowed("cycle", {"cycle": {"visible": False}}) is False and Q.allowed("cycle", None) is False and Q.allowed("cycle", {"cycle": {"visible": True}})
    assert Q.allowed("quit", {"quit": {"on": False}}) is False and Q.allowed("quit", {"quit": {"on": True}})
    assert Q.allowed("sleep", None) and Q.allowed(None, None)


def test_the_answer_to_a_day_question_is_a_note_about_the_day_never_a_health_event(db):
    series = _guess_series()
    for d, v in series["sleep_hours"].items():
        log(db, U1, "sleep", d, duration=v, quality=6)
    for d, v in series["mood"].items():
        log(db, U1, "mood", d, mood=max(1, min(5, round(v / 2))))
    ref = f"context:{(TODAY - timedelta(days=1)).isoformat()}"
    # the day question may or may not be chosen against the other items of the day; answer it directly the way the route does
    item = {"id": inspector.item_id(TODAY.isoformat(), ref), "day": TODAY.isoformat(), "ref": ref, "kind": "question", "area": "mind", "text": "x", "why": {}, "status": "new",
            "ask": {"options": [{"id": "ctx:busy", "label": "A busy day"}]}, "created_at": NOW.isoformat()}
    doc_store.put(db, U1, inspector.ITEM, item["id"], item, when=NOW.isoformat())
    got = inspector.respond(db, U1, item["id"], "answer", "ctx:busy", now=NOW, tz=0)
    assert got["item"]["status"] == "answered" and got["item"]["reply"] == Q.CONTEXT_REPLY
    note = doc_store.get(db, U1, Q.CONTEXT_KIND, (TODAY - timedelta(days=1)).isoformat())
    assert note and note["tag"] == "busy"
    assert not [d for d in doc_store.list_docs(db, U1, "health_event", 20)]                      # nothing was saved as a health event


# --- reviews (5.5) -----------------------------------------------------------------------------------------------------------------------

def _week_series(today: date = MONDAY) -> dict:
    first, last = reviews.week_of(today)
    s: dict = {}
    for name, base in (("sleep_hours", 7.0), ("mood", 6.0), ("activity_minutes", 30.0)):
        days = [first + timedelta(days=i) for i in range(7) if not (name == "mood" and i in (2, 5))]
        s[name] = {d: base + 0.1 * (d.toordinal() % 3) for d in days}
    return s


def test_the_week_review_counts_match_the_logs():
    first, last = reviews.week_of(MONDAY)
    assert (first, last) == (date(2026, 11, 30), date(2026, 12, 6))
    series = _week_series()
    week = reviews.build_week(series, MONDAY, {"entries": [], "stats": {}}, [], None)
    assert week["id"] == "week:2026-11-30" and week["kind"] == "week" and week["start"] == "2026-11-30" and week["end"] == "2026-12-06"
    logged = next(p for p in week["parts"] if p["id"] == "logged")
    assert "7 of 7 days" in logged["text"] and "sleep on 7" in logged["text"] and "mood on 5" in logged["text"]     # counted from the data
    for part in week["parts"]:
        plain(part["text"])
    assert week["note"] == reviews.NOTE_WEEK and "not a diagnosis" in week["note"]


def test_a_quiet_week_has_no_review_and_nothing_is_padded():
    series = daily("mood", MONDAY - timedelta(days=3), [5.0, 5.0], 0)
    assert reviews.build_week(series, MONDAY, {"entries": [], "stats": {}}, [], None) is None
    assert reviews.build_week({}, MONDAY, {"entries": [], "stats": {}}, [], None) is None


def test_a_miss_is_said_as_plainly_as_a_hit():
    first, last = reviews.week_of(MONDAY)
    entries = []
    for i, scored in enumerate(("hit", "hit", "miss")):
        d = first + timedelta(days=i)
        entries.append({"link": ["sleep_hours", "mood"], "made_on": d.isoformat(), "target": d.isoformat(), "scored": scored, "x_now": 5.0, "x_usual": 7.0, "y_usual": 6.0,
                        "tie_band": 0.2, "expected": "lower"})
    ledger = {"entries": entries, "stats": {pl.key("sleep_hours", "mood"): {"hit": 2, "miss": 1}}}
    parts = {p["id"]: p["text"] for p in reviews.guess_parts(ledger, first, last) }
    assert "right 2 of 3 times" in parts["held"] and "wrong 1 of 3 times" in parts["missed"]
    assert "still only learning" in parts["missed"]
    for text in parts.values():
        plain(text)


def test_a_guess_that_stopped_holding_is_said_to_be_left_out():
    first, last = reviews.week_of(MONDAY)
    entries = [{"link": ["sleep_hours", "mood"], "made_on": first.isoformat(), "target": first.isoformat(), "scored": "miss", "x_now": 5.0, "x_usual": 7.0, "y_usual": 6.0,
                "tie_band": 0.2, "expected": "lower"}]
    ledger = {"entries": entries, "stats": {pl.key("sleep_hours", "mood"): {"hit": 1, "miss": 6}}}
    [part] = reviews.guess_parts(ledger, first, last)
    assert "stopped saying it" in part["text"]


def test_the_month_letter_counts_days_and_names_tests_that_were_run():
    first, last = reviews.month_of(date(2026, 12, 2))
    assert (first, last) == (date(2026, 11, 1), date(2026, 11, 30))
    series = {"sleep_hours": {first + timedelta(days=i): 7.0 for i in range(22)}, "mood": {first + timedelta(days=i): 6.0 for i in range(10)}}
    done = {"cat": "wind_down", "status": "finished", "finished_at": datetime(2026, 11, 20, tzinfo=timezone.utc).isoformat(), "result": {"text": f"{X.NO_DIFFERENCE} x"}}
    stopped = {"cat": "screens_off", "status": "stopped", "stopped_at": datetime(2026, 11, 25, tzinfo=timezone.utc).isoformat()}
    letter = reviews.build_month(series, date(2026, 12, 2), {"entries": [], "stats": {}}, [done, stopped])
    assert letter["id"] == "month:2026-11" and letter["title"] == "November in your own data"
    consistency = next(p for p in letter["parts"] if p["id"] == "consistency")
    assert "30 days" in consistency["text"] and "sleep on 22" in consistency["text"] and "mood on 10" in consistency["text"]
    ran = next(p for p in letter["parts"] if p["id"] == "experiments")["text"]
    assert "A set wind-down time" in ran and "stopped it early, which is fine" in ran
    for part in letter["parts"]:
        plain(part["text"])
    assert reviews.build_month({"mood": {first: 5.0}}, date(2026, 12, 2), {"entries": [], "stats": {}}, []) is None


def test_reviews_are_made_on_their_day_up_to_three_days_late_and_once():
    assert reviews.week_due(MONDAY, set()) and reviews.week_due(MONDAY + timedelta(days=3), set()) and not reviews.week_due(MONDAY + timedelta(days=4), set())
    assert not reviews.week_due(MONDAY, {"week:2026-11-30"})
    assert reviews.month_due(date(2026, 12, 1), set()) and not reviews.month_due(date(2026, 12, 6), set()) and not reviews.month_due(date(2026, 12, 1), {"month:2026-11"})


def test_the_look_saves_one_review_and_shows_one_card(db, monkeypatch):
    for k in range(0, 21):
        d = MONDAY - timedelta(days=k)
        log(db, U1, "sleep", d, duration=7.0, quality=6)
    monday_noon = datetime(2026, 12, 7, 19, 0, tzinfo=timezone.utc)
    inspector.inspect(db, U1, now=monday_noon, stage="full", tz=0)
    assert reviews.have(db, U1) == {"week:2026-11-30"}
    inspector.inspect(db, U1, now=monday_noon, stage="full", tz=0)
    assert reviews.have(db, U1) == {"week:2026-11-30"}                                          # a rerun makes nothing new
    kinds = [i for i in inspector.read(db, U1, "2026-12-07") if i["kind"] == "review"]
    assert len(kinds) == 1 and kinds[0]["ask"]["options"][0]["href"] == "/insights?review=week:2026-11-30"
    listed = reviews.list_public(db, U1)
    assert [r["id"] for r in listed] == ["week:2026-11-30"] and set(listed[0]) == {"id", "kind", "title", "start", "end", "parts", "note"}


def test_only_the_last_twelve_weeks_are_kept(db):
    for i in range(15):
        first = date(2026, 1, 5) + timedelta(days=7 * i)
        reviews.save(db, U1, {"id": reviews.week_id(first), "kind": "week", "start": first.isoformat(), "end": (first + timedelta(days=6)).isoformat(), "title": "Your week",
                              "parts": [{"id": "logged", "text": "x"}], "note": ""})
    assert len(reviews.have(db, U1)) == reviews.KEEP_WEEKS


# --- routines (5.7) ----------------------------------------------------------------------------------------------------------------------

def _drink_rows(entries):
    import hydration_engine as Hy
    return routines.drinks(entries, 0, Hy.normalize_type)


def test_yesterdays_drinks_are_a_draft_when_today_has_none(db):
    yesterday = TODAY - timedelta(days=1)
    for hour, kind in ((8, "tea"), (13, "water"), (17, "coffee")):
        log(db, U1, "hydration", yesterday, hour=hour, volume=250, type=kind)
    out = routines.shortcuts(db, U1, NOW, 0)
    [rep] = [s for s in out if s["kind"] == "repeat" and s["domain"] == "hydration"]
    assert len(rep["entries"]) == 3 and "750" in rep["detail"] and "Nothing is saved until you tap" in rep["detail"]
    log(db, U1, "hydration", TODAY, hour=8, volume=200, type="water")
    assert not [s for s in routines.shortcuts(db, U1, NOW, 0) if s["kind"] == "repeat" and s["domain"] == "hydration"]       # today already has a drink


def test_a_log_saved_with_a_date_only_is_not_a_time_of_day(db):
    """A date-only log is stored at midnight; it must never become "your usual tea at 12:00 am" or part of a repeat."""
    for k in range(1, 8):
        save_domain(db, "hydration", DOMAINS["hydration"], U1, {"volume": 250, "type": "tea", "date": (TODAY - timedelta(days=k)).isoformat()})
    assert routines.shortcuts(db, U1, NOW.replace(hour=0, minute=10), 0) == []
    log(db, U1, "hydration", TODAY - timedelta(days=1), hour=9, volume=250, type="tea")
    log(db, U1, "hydration", TODAY - timedelta(days=1), hour=15, volume=300, type="water")
    [rep] = routines.shortcuts(db, U1, NOW, 0)
    assert len(rep["entries"]) == 2                                                             # the date-only ones are left out of the repeat


def test_alcohol_is_never_repeated_and_a_fluid_plan_gets_no_drink_shortcuts(db):
    yesterday = TODAY - timedelta(days=1)
    log(db, U1, "hydration", yesterday, hour=20, volume=330, type="alcohol")
    log(db, U1, "hydration", yesterday, hour=21, volume=330, type="alcohol")
    assert routines.shortcuts(db, U1, NOW, 0) == []
    log(db, U1, "hydration", yesterday, hour=9, volume=250, type="tea")
    log(db, U1, "hydration", yesterday, hour=15, volume=250, type="tea")
    [rep] = routines.shortcuts(db, U1, NOW, 0)
    assert all(e["type"] != "alcohol" for e in rep["entries"]) and len(rep["entries"]) == 2
    assert routines.shortcuts(db, U1, NOW, 0, fluid_restricted=True) == []


def test_a_usual_drink_shows_near_its_time_and_not_after_it_was_logged(db):
    for k in range(1, 6):
        log(db, U1, "hydration", TODAY - timedelta(days=k), hour=8, minute=k, volume=250, type="tea")
    morning = NOW.replace(hour=7, minute=50)
    [usual] = [s for s in routines.shortcuts(db, U1, morning, 0) if s["kind"] == "routine"]
    assert usual["label"] == "Your usual 250 ml of tea" and "8:03 am" in usual["detail"]
    assert not [s for s in routines.shortcuts(db, U1, NOW.replace(hour=2), 0) if s["kind"] == "routine"]            # far too early
    assert not [s for s in routines.shortcuts(db, U1, NOW.replace(hour=14), 0) if s["kind"] == "routine"]           # many hours too late
    log(db, U1, "hydration", TODAY, hour=7, minute=45, volume=250, type="tea")
    assert not [s for s in routines.shortcuts(db, U1, morning, 0) if s["kind"] == "routine"]


def test_a_shortcut_is_rebuilt_on_the_server_and_an_unknown_id_saves_nothing(db):
    yesterday = TODAY - timedelta(days=1)
    log(db, U1, "hydration", yesterday, hour=9, volume=250, type="tea")
    log(db, U1, "hydration", yesterday, hour=15, volume=300, type="water")
    [rep] = routines.shortcuts(db, U1, NOW, 0)
    with pytest.raises(LookupError):
        routines.log_shortcut(db, U1, "feedfacecafe", NOW, 0)
    with pytest.raises(LookupError):
        routines.log_shortcut(db, U2, rep["id"], NOW, 0)                                      # someone else's shortcut id is nothing
    got = routines.log_shortcut(db, U1, rep["id"], NOW, 0)
    assert got == {"status": "success", "logged": 2, "domain": "hydration"}
    from health_logs import list_domain
    today_rows = [e for e in list_domain(db, "hydration", DOMAINS["hydration"], U1, 3)["entries"] if str(e["date"]).startswith(TODAY.isoformat())]
    assert sorted(float(e["volume"]) for e in today_rows) == [250.0, 300.0]
    with pytest.raises(LookupError):
        routines.log_shortcut(db, U1, rep["id"], NOW, 0)                                      # it was a draft for an empty day; now it is not


def test_repeat_yesterdays_meals(db):
    yesterday = TODAY - timedelta(days=1)
    log(db, U1, "nutrition", yesterday, hour=8, description="oats and fruit", calories=320, meal_type="breakfast")
    log(db, U1, "nutrition", yesterday, hour=13, description="dal and rice", calories=600, meal_type="lunch")
    [rep] = [s for s in routines.shortcuts(db, U1, NOW, 0) if s["domain"] == "nutrition"]
    assert rep["label"] == "Repeat yesterday's meals" and len(rep["entries"]) == 2
    assert routines.log_shortcut(db, U1, rep["id"], NOW, 0)["logged"] == 2


def _ignored(db, uid, kind, n, now=NOW):
    for i in range(n):
        made = now - timedelta(days=n - i, hours=1)
        doc_store.put(db, uid, "notification", f"n{kind}{i}", {"id": f"n{kind}{i}", "kind": kind, "title": "t", "body": "b", "created_at": made.isoformat(), "local_date": made.date().isoformat(),
                                                           "read": False, "dedupe_key": f"{kind}:{i}"}, when=made.isoformat())


def test_five_ignored_reminders_in_a_row_pause_the_kind_and_ask_once(db):
    _ignored(db, U1, "water", 5)
    settings = notifications.load_settings(db, U1)
    asked = routines.review_reminders(db, U1, NOW, 0, settings, [])
    assert [q["ref"] for q in asked] == ["reminder:water"] and routines.is_paused(routines.load_state(db, U1), "water")
    q = asked[0]
    assert q["kind"] == "question" and [o["id"] for o in q["ask"]["options"]] == ["keep", "stop"]
    plain(q["text"])
    routines.mark_asked(db, U1, ["water"])
    assert routines.review_reminders(db, U1, NOW, 0, settings, []) == []                          # asked once; still paused until answered
    assert routines.is_paused(routines.load_state(db, U1), "water")


def test_four_ignored_reminders_or_an_opened_one_do_not_pause(db):
    _ignored(db, U1, "water", 4)
    assert routines.review_reminders(db, U1, NOW, 0, notifications.load_settings(db, U1), []) == []
    assert not routines.is_paused(routines.load_state(db, U1), "water")
    rows = [{"kind": "water", "created_at": (NOW - timedelta(days=i + 1)).isoformat(), "read": i == 2} for i in range(6)]
    assert routines.ignored_in_a_row(rows, "water", NOW) == 2                                      # the newest two were ignored, then one was opened
    young = [{"kind": "water", "created_at": (NOW - timedelta(minutes=30)).isoformat(), "read": False}]
    assert routines.ignored_in_a_row(young, "water", NOW) == 0                                     # too young to be called ignored


def test_medicine_reminders_are_never_paused_or_moved(db):
    _ignored(db, U1, "med", 8)
    routines.review_reminders(db, U1, NOW, 0, notifications.load_settings(db, U1), [])
    assert "med" not in routines.load_state(db, U1) and "med" not in routines.KINDS


def test_keep_them_starts_again_and_turn_off_switches_the_setting_off(db):
    _ignored(db, U1, "water", 5)
    routines.review_reminders(db, U1, NOW, 0, notifications.load_settings(db, U1), [])
    assert routines.answer(db, U1, "water", "keep", NOW) == "Okay, they will keep coming."
    state = routines.load_state(db, U1)
    assert not routines.is_paused(state, "water") and state["water"]["since"]
    assert routines.review_reminders(db, U1, NOW + timedelta(hours=1), 0, notifications.load_settings(db, U1), []) == []   # the old ones are not counted again
    _ignored(db, U1, "winddown", 5)
    routines.review_reminders(db, U1, NOW, 0, notifications.load_settings(db, U1), [])
    assert "turned them off" in routines.answer(db, U1, "winddown", "stop", NOW)
    assert notifications.load_settings(db, U1)["types"]["winddown"] is False
    with pytest.raises(ValueError):
        routines.answer(db, U1, "med", "stop", NOW)
    with pytest.raises(ValueError):
        routines.answer(db, U1, "water", "maybe", NOW)


def test_the_water_reminder_follows_the_first_drink_and_never_starts_before_quiet_hours_end():
    firsts = {f"2026-12-0{i}": 9 * 60 for i in range(1, 8)}
    assert routines.water_wake(firsts, 7 * 60) == 9 * 60 - routines.LEAD_MIN
    assert routines.water_wake(firsts, 8 * 60 + 55) == 8 * 60 + 55                                  # never earlier than their quiet hours end
    assert routines.water_wake({k: v for k, v in list(firsts.items())[:3]}, 7 * 60) is None          # three days is not enough to learn from


def test_a_paused_reminder_is_not_sent_and_a_learned_wake_moves_the_water_slot(db):
    notifications.save_settings(db, U1, notifications.normalize_settings({"quiet_hours": {"enabled": False}, "channels": {"in_app": True}}, notifications.default_settings()))
    doc_store.put(db, U1, routines.STATE_KIND, routines.STATE_KEY, {"water": {"paused": True}, "winddown": {"paused": True}})
    assert notifications.generate_due(db, U1, NOW.replace(hour=10)) == []
    assert routines.learned_wake({"water": {"wake": 600}}) == 600 and routines.learned_wake({"water": {"wake": "x"}}) is None and routines.learned_wake({}) is None


# --- the drafted note for a visit (5.7) ---------------------------------------------------------------------------------------------------

def _symptom_entries(days: list[int], severity=4, name="headache"):
    return [{"symptom": name, "severity": severity, "date": f"{(TODAY - timedelta(days=k)).isoformat()}T08:00:00+00:00"} for k in days]


def test_the_visit_note_holds_only_what_the_log_says_and_names_no_cause():
    entries = _symptom_entries([0, 1, 3, 5], 4) + _symptom_entries([9], 7)
    note = care_draft.note("headache", entries, TODAY)
    text = " ".join(note["lines"])
    assert note["title"] == "A note for your visit about headache"
    assert "on 5 of the last 30 days, and on 4 of the last 7" in text and "between 4 and 7 out of 10" in text and "Bubbles has not recorded anything" in text
    plain(text)
    assert "because" not in text and "cause" not in text and "caused" not in text


def test_the_visit_note_is_left_out_when_the_log_has_nothing():
    assert care_draft.note("headache", [], TODAY) is None
    assert care_draft.note("headache", _symptom_entries([40]), TODAY) is None                       # older than the window
    assert care_draft.note("headache", _symptom_entries([1], name="nausea"), TODAY) is None
    assert set(care_draft.drafts(_symptom_entries([0, 1, 2]), ["headache", "nausea"], TODAY)) == {"headache"}


def test_the_care_item_carries_its_note_and_it_stays_private(db):
    for k in (0, 1, 3, 5):
        log(db, U1, "symptoms", TODAY - timedelta(days=k), symptom="headache", severity=4)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    [care] = [i for i in inspector.read(db, U1, TODAY.isoformat()) if i["kind"] == "care"]
    assert care["draft"]["title"] == "A note for your visit about headache" and len(care["draft"]["lines"]) >= 4
    assert not [i for i in inspector.read(db, U2, TODAY.isoformat())]


# --- tests on yourself through the daily look (5.6) --------------------------------------------------------------------------------------

def _sleep_history(db, uid=U1, days=24):
    for k in range(0, days):
        log(db, uid, "sleep", TODAY - timedelta(days=k), duration=6.5 + 0.2 * (k % 4), quality=5 + k % 3)


def test_the_look_offers_one_test_and_starting_it_runs_through_the_inbox(db):
    _sleep_history(db)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    offers = [i for i in inspector.items_of_day(db, U1, TODAY.isoformat()) if i["ref"].startswith(inspector_loop.PROPOSE_REF)]
    assert len(offers) == 1
    offer = offers[0]
    assert [o["id"] for o in offer["ask"]["options"]] == ["start2", "start4", "decline"] and offer["meta"]["cat"] in X.CATALOGUE
    assert "not proof" in offer["why"]["note"] and "Nothing medical" in offer["why"]["note"]
    plain(offer["text"])
    got = inspector.respond(db, U1, offer["id"], "answer", "start2", now=NOW, tz=0)
    live = X.running(X.load_all(db, U1))
    assert got["item"]["status"] == "answered" and live and live["design"] == "ab" and live["start"] == TODAY.isoformat()


def test_declining_a_test_is_remembered_and_a_second_test_is_not_started_while_one_runs(db):
    _sleep_history(db)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    offer = next(i for i in inspector.items_of_day(db, U1, TODAY.isoformat()) if i["ref"].startswith(inspector_loop.PROPOSE_REF))
    inspector.respond(db, U1, offer["id"], "answer", "decline", now=NOW, tz=0)
    assert X.running(X.load_all(db, U1)) is None
    later = NOW + timedelta(days=1)
    inspector.inspect(db, U1, now=later, stage="full", tz=0)
    again = [i for i in inspector.items_of_day(db, U1, later.date().isoformat()) if i["ref"] == offer["ref"]]
    assert again == []                                                                              # declined: not offered again soon


def test_a_running_test_adds_a_daily_step_that_counts_as_the_one_question(db):
    _sleep_history(db)
    start = TODAY - timedelta(days=8)
    X.start(db, U1, "screens_off", "sleep_hours", "ab", start)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    items = inspector.items_of_day(db, U1, TODAY.isoformat())
    step = [i for i in items if i["ref"].startswith("exp:")]
    assert len(step) == 1 and step[0]["ask"]["options"][0]["id"] == "did" and step[0]["text"].startswith("Day 9 of 14.")
    assert sum(1 for i in items if rank.is_question({"kind": i["kind"], "ask": i["ask"]})) <= rank.MAX_QUESTIONS
    inspector.respond(db, U1, step[0]["id"], "answer", "did", now=NOW, tz=0)
    assert TODAY.isoformat() in X.running(X.load_all(db, U1))["done"]


def test_a_finished_test_is_analysed_by_the_look_and_said_once(db):
    for k in range(0, 40):
        d = TODAY - timedelta(days=k)
        w = 6.0 if (TODAY - timedelta(days=k)) < TODAY - timedelta(days=0) and k > 7 else 8.0
        log(db, U1, "sleep", d, duration=w, quality=5)
    start = TODAY - timedelta(days=15)
    exp = X.start(db, U1, "screens_off", "sleep_hours", "ab", start)
    for i in range(7, 14):
        X.mark_day(db, U1, exp["id"], start + timedelta(days=i), True)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    stored = doc_store.get(db, U1, X.KIND, exp["id"])
    assert stored["status"] == "finished" and stored["result"]["text"]
    miles = [i for i in inspector.read(db, U1, TODAY.isoformat()) if i["kind"] == "milestone" and "finished" in i["text"]]
    assert len(miles) == 1 and X.NOT_PROOF in miles[0]["text"] or X.NO_DIFFERENCE in miles[0]["text"] or "not enough logged days" in miles[0]["text"]
    plain(miles[0]["text"])


def test_the_water_test_is_not_proposed_to_someone_with_a_fluid_plan(db, monkeypatch):
    for k in range(0, 24):
        d = TODAY - timedelta(days=k)
        log(db, U1, "hydration", d, volume=500)
        if k % 4 == 0:
            log(db, U1, "symptoms", d, symptom="headache", severity=4)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    assert [i for i in inspector.items_of_day(db, U1, TODAY.isoformat()) if "water_by_noon" in i["ref"]]       # offered when nothing rules it out
    monkeypatch.setattr(inspector_loop, "blocked", lambda *a, **k: frozenset({"fluid_restricted"}))
    later = NOW + timedelta(days=15)
    for k in range(0, 15):
        log(db, U1, "hydration", later.date() - timedelta(days=k), volume=500)
        if k % 4 == 0:
            log(db, U1, "symptoms", later.date() - timedelta(days=k), symptom="headache", severity=4)
    inspector.inspect(db, U1, now=later, stage="full", tz=0)
    assert not [i for i in inspector.items_of_day(db, U1, later.date().isoformat()) if "water_by_noon" in i["ref"]]


# --- what the look learns (5.8) ----------------------------------------------------------------------------------------------------------

def test_the_look_learns_regular_areas_and_useful_kinds_as_person_model_evidence():
    series = {"sleep_hours": {TODAY - timedelta(days=k): 7.0 for k in range(20)}, "mood": {TODAY - timedelta(days=k): 5.0 for k in range(3)}}
    prefs = {"opens": [], "interest": {"kind:insight": {"useful": 4, "dismissed": 1}, "kind:nudge": {"useful": 1, "dismissed": 3}}}
    got = inspector_loop.learned(prefs, series, TODAY)
    assert ("areas_used", "sleep", "regular_logs", "regular_logs", 2.0) in got
    assert not any(v == "mood" for _t, v, *_ in got)                                                 # three days is not regular
    assert ("useful_kinds", "insight", "inbox", "found_useful", 2.0) in got and not any(v == "nudge" for _t, v, *_ in got)


def test_what_is_learned_is_replaced_not_piled_up_and_a_prior_cannot_decide(db):
    items = [("areas_used", "sleep", "regular_logs", "regular_logs", 2.0)]
    person_model.observe_learned(db, U1, items, NOW, replace=inspector_loop.LEARNED_SOURCES)
    person_model.observe_learned(db, U1, items, NOW + timedelta(days=1), replace=inspector_loop.LEARNED_SOURCES)
    ev = doc_store.get(db, U1, person_model.KIND, person_model.KEY)["traits"]["areas_used"]["evidence"]
    assert len(ev) == 1 and ev[0]["value"] == "sleep"
    person_model.observe_learned(db, U1, [], NOW + timedelta(days=2), replace=inspector_loop.LEARNED_SOURCES)
    assert not doc_store.get(db, U1, person_model.KIND, person_model.KEY)["traits"].get("areas_used", {}).get("evidence")    # a fact that stopped being true is removed


def test_the_understanding_page_reads_a_person_with_several_learned_areas_and_kinds(env):
    """A person who logs several areas and finds several kinds useful: the page sentence joins them (it once failed with a server error for more than one)."""
    items = [("areas_used", a, "regular_logs", "regular_logs", 2.0) for a in ("sleep", "mood", "move")] + \
            [("useful_kinds", k, "inbox", "found_useful", 2.0) for k in ("insight", "review")]
    person_model.observe_learned(env.db, USER, items, NOW, replace=inspector_loop.LEARNED_SOURCES)
    got = env.client.get("/me/understanding", headers=H)
    assert got.status_code == 200
    lines = {t["id"]: t["line"] for t in got.json()["traits"]}
    assert lines["areas_used"] == "You log your sleep, mood and movement regularly."
    assert lines["useful_kinds"] == "You find links and changes in your logs and your weekly and monthly reviews useful."
    for line in lines.values():
        plain(line)


# --- the HTTP surface (5.4 to 5.7) -------------------------------------------------------------------------------------------------------

def test_the_new_routes_need_a_signed_in_person(env):
    c = env.client
    assert c.get("/me/reviews").status_code == 401 and c.get("/me/experiments").status_code == 401
    assert c.post("/me/experiments", json={"cat": "wind_down"}).status_code == 401
    assert c.post("/me/experiments/x", json={"action": "stop"}).status_code == 401 and c.post("/me/shortcuts/x").status_code == 401


def test_tests_on_yourself_over_http(env):
    c = env.client
    assert c.get("/me/experiments", headers=H).json()["running"] is None
    assert c.post("/me/experiments", json={"cat": "take_a_pill"}, headers=H).status_code == 422
    assert c.post("/me/experiments", json={"cat": "wind_down", "design": "weekly"}, headers=H).status_code == 422
    assert c.post("/me/experiments", json={"cat": "wind_down"}, headers=H).status_code == 409            # nothing logged yet: nothing to compare
    for k in range(0, 24):
        log(env.db, USER, "sleep", TODAY - timedelta(days=k), duration=7.0 + 0.1 * (k % 3), quality=6)
    view = c.get("/me/experiments", headers=H).json()
    assert {v["cat"]: v["can_start"] for v in view["catalogue"]}["wind_down"] is True
    started = c.post("/me/experiments", json={"cat": "wind_down", "design": "abab"}, headers=H)
    assert started.status_code == 200 and started.json()["experiment"]["of"] == 28
    assert c.post("/me/experiments", json={"cat": "screens_off"}, headers=H).status_code == 409           # one at a time
    exp_id = started.json()["experiment"]["id"]
    assert c.post(f"/me/experiments/{exp_id}", json={"action": "did"}, headers=H).status_code == 409      # day one is a day as usual
    assert c.post(f"/me/experiments/{exp_id}", json={"action": "fly"}, headers=H).status_code == 422
    assert c.post("/me/experiments/nothing:2026-01-01", json={"action": "stop"}, headers=H).status_code == 404
    stopped = c.post(f"/me/experiments/{exp_id}", json={"action": "stop"}, headers=H)
    assert stopped.status_code == 200 and stopped.json()["experiment"]["status"] == "stopped"
    after = c.get("/me/experiments", headers=H).json()
    assert after["running"] is None and [f["status"] for f in after["finished"]] == ["stopped"]


def test_shortcuts_ride_in_the_today_bundle_and_are_logged_by_id_only(env, monkeypatch):
    c = env.client
    yesterday = TODAY - timedelta(days=1)
    log(env.db, USER, "hydration", yesterday, hour=9, volume=250, type="tea")
    log(env.db, USER, "hydration", yesterday, hour=15, volume=300, type="water")
    body = c.get("/today", headers=H).json()
    [sc] = body["shortcuts"]
    assert set(sc) == {"id", "kind", "label", "detail"}                                                   # the entries are not sent: the server rebuilds them
    assert c.post("/me/shortcuts/feedfacecafe", headers=H).status_code == 404
    done = c.post(f"/me/shortcuts/{sc['id']}", headers=H)
    assert done.status_code == 200 and done.json()["logged"] == 2
    assert c.get("/today", headers=H).json()["shortcuts"] == []                                           # today has drinks now
    monkeypatch.setattr("loop_api.shortcuts_for_today", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    again = c.get("/today", headers=H).json()
    assert again["shortcuts"] == [] and again["trackers"]                                                 # a failing part is only empty


def test_reviews_are_listed_for_their_owner_only(env):
    c = env.client
    reviews.save(env.db, USER, {"id": "week:2026-11-30", "kind": "week", "start": "2026-11-30", "end": "2026-12-06", "title": "Your week", "parts": [{"id": "logged", "text": "x"}], "note": "n"})
    reviews.save(env.db, U2, {"id": "week:2026-11-23", "kind": "week", "start": "2026-11-23", "end": "2026-11-29", "title": "Your week", "parts": [{"id": "logged", "text": "y"}], "note": "n"})
    got = c.get("/me/reviews", headers=H).json()
    assert got["status"] == "success" and [r["id"] for r in got["reviews"]] == ["week:2026-11-30"]
