"""The daily inspector end to end on the fake database: a run twice in a day changes nothing, a run that fails shows nothing, the support hold,
the answers, the Settings switch, the one phone notification, and the HTTP surface (plan 5.2, 5.3, 5.8 and 5.10)."""
from __future__ import annotations

import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import doc_store  # noqa: E402
import inbox_rank as rank  # noqa: E402
import inspector  # noqa: E402
import reviews  # noqa: E402
import notifications  # noqa: E402
import open_threads  # noqa: E402
import push_fcm  # noqa: E402
from fake_db import FakeDB  # noqa: E402
from health_logs import DOMAINS, save_domain  # noqa: E402
from test_chat_http_flow import H, USER, env  # noqa: E402,F401

U1, U2 = "00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"
NOW = datetime.now(timezone.utc).replace(hour=19, minute=0, second=0, microsecond=0)   # inside the default evening window; the logs are dated from it
TODAY = NOW.date()


@pytest.fixture(autouse=True)
def _no_reviews_here(monkeypatch):
    """These tests are about the first phase's inbox and run on whatever day it is today: the weekly review and monthly letter (tested in test_loop.py with
    fixed dates) would add a card on some weekdays and not on others."""
    monkeypatch.setattr(reviews, "week_due", lambda *a, **k: False)
    monkeypatch.setattr(reviews, "month_due", lambda *a, **k: False)


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "inspector-test-key")
    import consent
    consent._cache.clear()
    return FakeDB({"t1": U1, "t2": U2})


def log(db, uid, slug, day: date, **fields):
    save_domain(db, slug, DOMAINS[slug], uid, {**fields, "date": f"{day.isoformat()}T07:30:00+00:00"})


def quiet_water(db, uid=U1, stopped_days=5):
    """A person who usually logs a drink and has gone quiet: the inspector's gap."""
    for k in range(stopped_days, 25):
        log(db, uid, "hydration", TODAY - timedelta(days=k), volume=500)


def symptom_week(db, uid=U1, name="headache"):
    for k in (0, 1, 3, 5):
        log(db, uid, "symptoms", TODAY - timedelta(days=k), symptom=name, severity=4)


def items(db, uid=U1):
    return inspector.read(db, uid, TODAY.isoformat())


# --- one run a day ---------------------------------------------------------------------------------------------------------------------

def test_the_first_open_of_a_day_runs_the_cheap_steps_and_shows_them(db):
    quiet_water(db)
    out = inspector.today(db, U1, 0, now=NOW, background=False)
    assert out["enabled"] and [i["kind"] for i in out["items"]] == ["question"] and "5 days since" in out["items"][0]["text"]
    run = doc_store.get(db, U1, inspector.RUN, "last")
    assert run["day"] == TODAY.isoformat() and run["stage"] == "cheap" and run["tries"] == 0 and "text" not in str(run)   # numbers and ids only
    assert inspector.today(db, U1, 0, now=NOW, background=False)["items"] == out["items"]   # opening again changes nothing


def test_a_run_twice_in_a_day_changes_nothing(db):
    quiet_water(db)
    symptom_week(db)
    first = inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    snapshot = (doc_store.get(db, U1, inspector.RUN, "last"), sorted((d["key"], str(d["payload"])) for d in doc_store.list_docs(db, U1, inspector.ITEM)),
                doc_store.get(db, U1, inspector.PREFS, "me"))
    assert first["stage"] == "full" and first["items"] >= 2
    assert inspector.inspect(db, U1, now=NOW, stage="full", tz=0) == {"skipped": "done"}
    assert inspector.inspect(db, U1, now=NOW + timedelta(minutes=40), stage="cheap", tz=0) == {"skipped": "done"}
    assert snapshot == (doc_store.get(db, U1, inspector.RUN, "last"), sorted((d["key"], str(d["payload"])) for d in doc_store.list_docs(db, U1, inspector.ITEM)),
                        doc_store.get(db, U1, inspector.PREFS, "me"))


def test_the_full_look_replaces_the_provisional_items_and_keeps_what_the_person_already_did(db):
    quiet_water(db)
    inspector.today(db, U1, 0, now=NOW, background=False)
    gap = inspector.read(db, U1, TODAY.isoformat())[0]
    inspector.respond(db, U1, gap["id"], "useful", now=NOW, tz=0)
    symptom_week(db)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    got = inspector.read(db, U1, TODAY.isoformat())
    assert [i["kind"] for i in got][0] == "care"                                   # a care item always wins its day
    assert gap["id"] in [i["id"] for i in got] and next(i for i in got if i["id"] == gap["id"])["status"] == "useful"
    assert doc_store.get(db, U1, inspector.RUN, "last")["stage"] == "full"


def test_a_run_that_fails_halfway_shows_nothing_and_a_later_run_recovers(db, monkeypatch):
    quiet_water(db)
    real = inspector.save_prefs

    def boom(*a, **k):
        raise RuntimeError("the database went away")
    monkeypatch.setattr(inspector, "save_prefs", boom)
    with pytest.raises(RuntimeError):
        inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    assert doc_store.get(db, U1, inspector.RUN, "last") is None and items(db) == []   # the items were written, but the run that names them was not
    assert inspector.today(db, U1, 0, now=NOW, background=False) == {"enabled": True, "items": []}   # never a half-written inbox
    monkeypatch.setattr(inspector, "save_prefs", real)
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    assert len(items(db)) == 1


def test_a_slow_person_is_kept_to_the_cheap_steps_and_retried_only_twice(db):
    quiet_water(db)
    ticks = iter(range(0, 100, 10))
    out = inspector.inspect(db, U1, now=NOW, stage="full", tz=0, budget_s=2.0, clock=lambda: float(next(ticks)))
    assert out["over_budget"] and out["stage"] == "cheap" and len(items(db)) == 1
    run = doc_store.get(db, U1, inspector.RUN, "last")
    assert run["over_budget"] and run["tries"] == 1
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0, budget_s=2.0, clock=lambda: float(next(ticks)))
    assert inspector.inspect(db, U1, now=NOW, stage="full", tz=0, budget_s=2.0) == {"skipped": "tries"}


# --- 5.10 rules --------------------------------------------------------------------------------------------------------------------------

def test_after_a_positive_checkin_only_support_items_are_shown_for_seven_days(db):
    quiet_water(db)
    symptom_week(db)
    doc_store.put(db, U1, "mind_screen", f"phq2:{TODAY.isoformat()}", {"kind": "phq2", "score": 4, "positive": True, "date": TODAY.isoformat()})
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    assert {i["kind"] for i in items(db)} == {"care"}                                  # the gap question is not support: it waits
    later = NOW + timedelta(days=7)
    assert inspector.support_hold(db, U1, later.date()) is False and inspector.support_hold(db, U1, (later - timedelta(days=1)).date()) is True


def test_after_a_hard_moment_in_orbit_only_support_items_are_shown(db):
    quiet_water(db)
    doc_store.put(db, U1, "orbit_tension", TODAY.isoformat(), {"marked": True})
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    assert items(db) == []
    assert inspector.support_hold(db, U1, TODAY + timedelta(days=7)) is False


def test_a_follow_up_about_something_the_person_raised_is_support_and_closing_it_is_one_tap(db):
    open_threads.observe  # the module under test is real; the thread is written the way observe() writes it
    doc_store.put(db, U1, open_threads.KIND, "headache", {"concept": "headache", "opened_at": (NOW - timedelta(days=2)).isoformat(), "severity": 5})
    doc_store.put(db, U1, "mind_screen", f"gad2:{TODAY.isoformat()}", {"kind": "gad2", "score": 4, "positive": True, "date": TODAY.isoformat()})
    inspector.today(db, U1, 0, now=NOW, background=False)
    [item] = items(db)
    assert item["kind"] == "question" and item["text"].startswith("A few days ago you mentioned") and [o["id"] for o in item["ask"]["options"]] == ["better", "same", "worse"]
    got = inspector.respond(db, U1, item["id"], "answer", "better", now=NOW, tz=0)
    assert got["item"]["status"] == "answered" and doc_store.get(db, U1, open_threads.KIND, "headache")["closed_at"]
    with pytest.raises(ValueError):
        inspector.respond(db, U1, item["id"], "answer", "worse", now=NOW, tz=0)         # an answered item is not answered again


def test_nothing_in_the_phone_notification_names_a_topic():
    assert notifications.sanitise("system", inspector.PUSH_TITLE, inspector.PUSH_BODY) == (inspector.PUSH_TITLE, inspector.PUSH_BODY)
    text = f"{inspector.PUSH_TITLE} {inspector.PUSH_BODY}".lower()
    assert not any(w in text for w in ("sleep", "mood", "symptom", "quit", "orbit", "cycle", "partner", "mind", "heart"))


@pytest.fixture()
def phone(monkeypatch):
    sent = []
    monkeypatch.setattr(push_fcm, "configured", lambda: True)
    monkeypatch.setattr(push_fcm, "wanted", lambda *a, **k: True)
    monkeypatch.setattr(push_fcm, "deliver", lambda db, uid, notification, settings, **kw: sent.append(notification))
    return sent


def _phone_on(db, uid=U1):
    notifications.save_settings(db, uid, notifications.normalize_settings({"channels": {"push": True}, "quiet_hours": {"enabled": False}}, notifications.default_settings()))


def test_one_phone_notification_a_day_generic_and_only_for_a_topic_that_is_not_private(db, phone):
    quiet_water(db)
    _phone_on(db)
    out = inspector.inspect(db, U1, now=NOW, stage="full", tz=0, push=True)
    assert out["pushed"] and len(phone) == 1 and (phone[0]["title"], phone[0]["body"]) == (inspector.PUSH_TITLE, inspector.PUSH_BODY)
    assert doc_store.get(db, U1, inspector.PREFS, "me")["pushes"] == [TODAY.isoformat()]
    assert inspector.inspect(db, U1, now=NOW, stage="full", tz=0, push=True) == {"skipped": "done"} and len(phone) == 1


def test_a_private_topic_never_causes_a_notification(db, phone):
    symptom_week(db)
    doc_store.put(db, U1, "orbit_tension", TODAY.isoformat(), {"marked": True})
    _phone_on(db)
    out = inspector.inspect(db, U1, now=NOW, stage="full", tz=0, push=True)
    assert out["items"] >= 1 and not out["pushed"] and phone == []


def test_no_notification_outside_the_window_or_inside_quiet_hours_or_without_the_phone_switch(db, phone):
    quiet_water(db)
    early = NOW.replace(hour=5)
    _phone_on(db)
    assert not inspector.inspect(db, U1, now=early, stage="full", tz=0, push=True)["pushed"]
    other = FakeDB({"t": U2})
    quiet_water(other, U2)
    notifications.save_settings(other, U2, notifications.normalize_settings({"channels": {"push": True}, "quiet_hours": {"enabled": True, "start": "17:00", "end": "23:00"}},
                                                                            notifications.default_settings()))
    assert not inspector.inspect(other, U2, now=NOW, stage="full", tz=0, push=True)["pushed"] and phone == []
    third = FakeDB({"t": "00000000-0000-0000-0000-000000000003"})
    quiet_water(third, "00000000-0000-0000-0000-000000000003")
    monkey_wanted = push_fcm.wanted
    push_fcm.wanted = lambda *a, **k: False
    try:
        assert not inspector.inspect(third, "00000000-0000-0000-0000-000000000003", now=NOW, stage="full", tz=0, push=True)["pushed"]
    finally:
        push_fcm.wanted = monkey_wanted


def test_a_look_does_not_run_for_someone_who_switched_it_off_and_their_inbox_is_removed(db):
    quiet_water(db)
    inspector.today(db, U1, 0, now=NOW, background=False)
    assert len(items(db)) == 1
    assert inspector.set_enabled(db, U1, False) == {"status": "success", "enabled": False}
    assert doc_store.list_docs(db, U1, inspector.ITEM) == [] and doc_store.get(db, U1, inspector.RUN, "last") is None
    assert inspector.today(db, U1, 0, now=NOW, background=False) == {"enabled": False, "items": []}
    assert inspector.inspect(db, U1, now=NOW, stage="full", tz=0) == {"skipped": "off"}
    assert U1 not in inspector.active_people(db, NOW)
    inspector.set_enabled(db, U1, True)
    assert inspector.today(db, U1, 0, now=NOW, background=False)["enabled"]


def test_delete_all_my_data_removes_the_inbox_the_run_and_what_was_learned(db):
    quiet_water(db)
    inspector.today(db, U1, 0, now=NOW, background=False)
    inspector.respond(db, U1, items(db)[0]["id"], "fewer", now=NOW, tz=0)
    assert doc_store.get(db, U1, inspector.PREFS, "me")["interest"]
    doc_store.delete_everything(db, U1)
    for kind, key in ((inspector.RUN, "last"), (inspector.PREFS, "me")):
        assert doc_store.get(db, U1, kind, key) is None
    assert doc_store.list_docs(db, U1, inspector.ITEM) == []


# --- answers -----------------------------------------------------------------------------------------------------------------------------

def test_a_mood_question_is_one_tap_and_saves_through_the_same_path_as_the_mood_page(db):
    for k in range(5, 25):
        log(db, U1, "mood", TODAY - timedelta(days=k), mood=6)
    inspector.today(db, U1, 0, now=NOW, background=False)
    [item] = items(db)
    assert item["ref" if "ref" in item else "id"] and [o["id"] for o in item["ask"]["options"]][:5] == [f"face:{i}" for i in range(1, 6)] and item["ask"]["options"][-1]["id"] == "quiet"
    got = inspector.respond(db, U1, item["id"], "answer", "face:1", now=NOW, tz=0)
    assert "rough" in got["reply"] and "reach out right away" in got["reply"]            # the existing support wording, said the same way
    saved = [r for r in db.tables["mood_logs"] if r["user_id"] == U1][-1]
    assert saved["intensity"] == 2 and saved["user_confirmed"] is True


def test_quiet_on_purpose_is_respected_for_two_weeks(db):
    quiet_water(db)
    inspector.today(db, U1, 0, now=NOW, background=False)
    [item] = items(db)
    inspector.respond(db, U1, item["id"], "answer", "quiet", now=NOW, tz=0)
    assert doc_store.get(db, U1, inspector.PREFS, "me")["snooze"]["gap:hydration_ml"] == (TODAY + timedelta(days=14)).isoformat()


def test_not_now_hides_the_item_and_fewer_teaches_the_kind(db):
    quiet_water(db)
    for k in range(5, 25):
        log(db, U1, "mood", TODAY - timedelta(days=k), mood=6)
    inspector.today(db, U1, 0, now=NOW, background=False)
    first, second = items(db)[:2] if len(items(db)) > 1 else (items(db)[0], None)
    inspector.respond(db, U1, first["id"], "later", now=NOW, tz=0)
    assert first["id"] not in [i["id"] for i in items(db)]
    prefs = doc_store.get(db, U1, inspector.PREFS, "me")
    assert prefs["snooze"] and prefs["interest"] == {}                                # Not now teaches nothing
    if second:
        inspector.respond(db, U1, second["id"], "fewer", now=NOW, tz=0)
        assert doc_store.get(db, U1, inspector.PREFS, "me")["interest"]["kind:question"]["dismissed"] == 2


def test_someone_elses_item_is_not_there_and_a_bad_option_is_refused(db):
    quiet_water(db)
    inspector.today(db, U1, 0, now=NOW, background=False)
    [item] = items(db)
    with pytest.raises(LookupError):
        inspector.respond(db, U2, item["id"], "useful", now=NOW, tz=0)
    with pytest.raises(ValueError):
        inspector.respond(db, U1, item["id"], "answer", "nonsense", now=NOW, tz=0)
    with pytest.raises(ValueError):
        inspector.respond(db, U1, item["id"], "answer", "open", now=NOW, tz=0)    # a link option is followed, never answered
    with pytest.raises(ValueError):
        inspector.respond(db, U1, item["id"], "delete", now=NOW, tz=0)


def test_old_items_are_forgotten_two_weeks_later(db):
    quiet_water(db, stopped_days=5)
    inspector.today(db, U1, 0, now=NOW, background=False)
    old = items(db)[0]["id"]
    later = NOW + timedelta(days=16)
    inspector.inspect(db, U1, now=later, stage="cheap", tz=0)
    assert doc_store.get(db, U1, inspector.ITEM, old) is None


# --- the HTTP surface ---------------------------------------------------------------------------------------------------------------------

def test_the_routes_need_a_signed_in_person_and_the_cron_route_looks_like_no_route_without_the_secret(env, monkeypatch):
    c = env.client
    assert c.get("/me/inbox").status_code == 401 and c.post("/me/inbox/x", json={"action": "useful"}).status_code == 401
    assert c.put("/me/inbox/prefs", json={"enabled": False}).status_code == 401
    monkeypatch.setenv("BUBBLES_CRON_SECRET", "s3cret-value-for-tests")
    unknown = c.post("/definitely/not/a/route")
    for method in ("get", "post", "put", "delete"):
        assert getattr(c, method)("/internal/inspect/run").status_code == 404
    assert c.post("/internal/inspect/run", headers={"X-Cron-Secret": "wrong"}).status_code == 404 and unknown.status_code == 404
    ok = c.post("/internal/inspect/run", headers={"X-Cron-Secret": "s3cret-value-for-tests"})
    assert ok.status_code == 200 and set(ok.json()) >= {"status", "people", "inspected", "failed", "items"} and "user" not in str(ok.json())


def test_get_post_and_the_switch_over_http(env):
    c = env.client
    for k in range(5, 25):
        log(env.db, USER, "hydration", TODAY - timedelta(days=k), volume=500)
    got = c.get("/me/inbox", headers=H).json()
    assert got["status"] == "success" and got["enabled"] and len(got["items"]) == 1
    item = got["items"][0]
    assert c.post(f"/me/inbox/{item['id']}", json={"action": "bogus"}, headers=H).status_code == 422
    r = c.post(f"/me/inbox/{item['id']}", json={"action": "answer", "option": "nonsense"}, headers=H); assert r.status_code == 422, r.json()
    assert c.post("/me/inbox/2000-01-01:abcdef", json={"action": "useful"}, headers=H).status_code == 404
    done = c.post(f"/me/inbox/{item['id']}", json={"action": "useful"}, headers=H)
    assert done.status_code == 200 and done.json()["item"]["status"] == "useful"
    assert c.post(f"/me/inbox/{item['id']}", json={"action": "fewer"}, headers=H).status_code == 409
    assert c.put("/me/inbox/prefs", json={"enabled": False}, headers=H).json() == {"status": "success", "enabled": False}
    assert c.get("/me/inbox", headers=H).json()["items"] == []
    assert c.put("/me/inbox/prefs", json={"enabled": "maybe"}, headers=H).status_code == 422


def test_today_carries_the_inbox_and_a_failing_inbox_is_only_null(env, monkeypatch):
    c = env.client
    for k in range(5, 25):
        log(env.db, USER, "hydration", TODAY - timedelta(days=k), volume=500)
    body = c.get("/today", headers=H).json()
    assert body["inbox"]["enabled"] and len(body["inbox"]["items"]) == 1 and body["lede"]["text"]
    monkeypatch.setattr(inspector, "today", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    body = c.get("/today", headers=H).json()
    assert body["inbox"] is None and body["trackers"]


def test_opening_today_remembers_when_and_where_so_the_cron_can_look_at_the_right_time(db):
    inspector.today(db, U1, 330, now=NOW, background=False)
    prefs = doc_store.get(db, U1, inspector.PREFS, "me")
    assert prefs["tz"] == 330 and prefs["last_open"] == (NOW + timedelta(minutes=330)).date().isoformat() and len(prefs["opens"]) == 1
    assert U1 in inspector.active_people(db, NOW)
    assert U1 not in inspector.active_people(db, NOW + timedelta(days=33))
    assert rank.usual_minute(prefs) == rank.DEFAULT_MINUTE                                  # five opens are needed before the habit is trusted


def test_sleep_hours_and_sleep_ratings_against_mood_are_one_item(monkeypatch):
    result = {"insights": [
        {"id": "a", "domains": ["sleep_hours", "mood"], "status": "repeated_pattern", "strength": "strong", "n_days": 60, "lag_days": 1,
         "text": "On days after you slept longer, your logged mood tended to be higher."},
        {"id": "b", "domains": ["sleep_quality", "mood"], "status": "repeated_pattern", "strength": "moderate", "n_days": 60, "lag_days": 1,
         "text": "On days after better-rated sleep, your logged mood tended to be higher."}]}
    monkeypatch.setattr(inspector, "link_holds", lambda *a, **k: True)
    monkeypatch.setattr(inspector.prediction_ledger, "trust", lambda *a, **k: {"status": "unknown"})
    out = inspector.link_candidates(result, {}, {"a", "b"})
    assert [c["ref"] for c in out] == ["link:a"]
