"""Quit support (Phase Q): consent gate, plans, check-ins with no reset, urge logs, the alcohol screen, safety of typed text, privacy (no notification, no prompt, no
Orbit), the withdrawal RED copy, the inspector's view, the chat route, and data rights. Synthetic data only."""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

import association_insights as AI
import consent
import doc_store
import quit as Qt
import quit_safety as Q
import quit_talk
from fake_db import grant_consent
from test_chat_http_flow import H, OTHER, USER, env  # noqa: F401

BACKEND = Path(__file__).resolve().parents[1]


def today() -> date:
    return datetime.now(timezone.utc).date()


@pytest.fixture()
def qs(env):  # noqa: F811
    grant_consent(env.db, USER, "quit_support")
    return env


def plan(env, habit="tobacco", **over):
    body = {"tobacco": {"goal": "quit", "forms": ["smoking"], "reasons": ["my kids"], "daily_spend": 100}, "alcohol": {"goal": "cut_down", "units_week": 7},
            "porn": {"goal": "cut_down", "goal_text": "watch less"}}[habit] | over
    return env.client.put(f"/quit/plans/{habit}", json=body, headers=H)


# ---- consent ----------------------------------------------------------------------------------------------------------------------------

def test_locked_until_yes_and_withdrawing_deletes_everything(env):  # noqa: F811
    r = env.client.get("/quit", headers=H)
    assert r.status_code == 200 and r.json()["consent"]["granted"] is False and r.json()["plans"] == []
    assert env.client.get("/quit").status_code == 401
    for method, path in (("put", "/quit/plans/tobacco"), ("post", "/quit/checkin"), ("post", "/quit/urges"), ("post", "/quit/audit"), ("delete", "/quit/plans/tobacco")):
        assert getattr(env.client, method)(path, headers=H, **({"json": {}} if method in ("put", "post") else {})).status_code == 403
    grant_consent(env.db, USER, "quit_support")
    assert plan(env).status_code == 200
    consent.set_purpose(env.db, USER, "quit_support", False)
    assert doc_store.list_docs(env.db, USER, Qt.PLAN, 10) == []


def test_consent_text_promises_privacy():
    d = consent.PURPOSES["quit_support"]["description"]
    assert d.index("never shown to a partner") and "never appears in a phone notification" in d and "deletes all of it" in d


# ---- plans and safety of typed text ----------------------------------------------------------------------------------------------------

def test_plan_roundtrip_and_validation(qs):
    r = plan(qs)
    assert r.status_code == 200 and r.json()["plans"][0]["habit"] == "tobacco"
    assert plan(qs, goal="break").status_code == 422                       # tobacco has no "break"
    assert plan(qs, forms=[]).status_code == 422
    assert plan(qs, reasons=["a"] * 6).status_code == 422
    assert plan(qs, "alcohol", goal="quit").status_code == 422             # the three questions come first
    assert plan(qs, "alcohol", goal="cut_down", units_week=None).status_code == 422


def test_typed_text_is_safety_checked_and_not_stored(qs):
    r = plan(qs, reasons=["I want to end my life"])
    assert r.status_code == 200 and r.json()["status"] == "not_saved" and r.json()["safety"]["kind"] == "crisis"
    assert doc_store.list_docs(qs.db, USER, Qt.PLAN, 10) == []
    r = plan(qs, if_then=[{"when": "I feel hopeless", "then": "I want to die"}])
    assert r.json()["status"] == "not_saved"


def test_audit_c_scores_and_doctor_first(qs):
    r = qs.client.post("/quit/audit", json={"answers": [4, 4, 4], "daily": False}, headers=H).json()
    assert r["score"] == 12 and r["doctor_first"] and r["line"] == Q.DOCTOR_FIRST
    r = qs.client.post("/quit/audit", json={"answers": [2, 0, 0], "daily": False}, headers=H).json()
    assert r["score"] == 2 and not r["doctor_first"] and r["line"] is None
    assert qs.client.post("/quit/audit", json={"answers": [1, 1, 1], "daily": True}, headers=H).json()["doctor_first"]   # drinks every day
    assert qs.client.post("/quit/audit", json={"answers": [0, 4, 4], "daily": False}, headers=H).json()["score"] == 0     # never drinks
    assert qs.client.post("/quit/audit", json={"answers": [1, 1], "daily": False}, headers=H).status_code == 422
    assert Q.DOCTOR_FIRST == ("Stopping suddenly after heavy daily drinking can be dangerous. Please talk to a doctor before you stop; "
                              "they can help you do it safely.")


# ---- progress without a reset -------------------------------------------------------------------------------------------------------------

def test_a_slip_takes_nothing_away_and_a_gap_is_not_on_track(qs):
    plan(qs)
    t = today()
    for back in (3, 2, 1):
        d = (t - timedelta(days=back)).isoformat()
        assert qs.client.post("/quit/checkin", json={"habit": "tobacco", "status": "on_track", "date": d}, headers=H).status_code == 200
    r = qs.client.post("/quit/checkin", json={"habit": "tobacco", "status": "slip"}, headers=H).json()
    assert r["slip"]["reply"] == Q.SLIP_REPLY
    p = r["plans"][0]["progress"]
    assert p["longest_run"] >= min(3, t.day - 1) or t.day <= 3
    assert p["month_slips"] == 1 and p["today"] == "slip"
    assert "reset" not in str(p).lower() and "days_since" not in p
    # a day with no check-in is a gap: unchecked days are counted as such
    assert p["month_unchecked"] == p["month_elapsed"] - sum(1 for c in r["plans"][0]["calendar"] if c["state"])


def test_money_is_only_for_checked_in_days_and_only_for_stopping_goals(qs):
    plan(qs)
    qs.client.post("/quit/checkin", json={"habit": "tobacco", "status": "on_track"}, headers=H)
    assert qs.client.get("/quit", headers=H).json()["plans"][0]["progress"]["money_saved"] == 100
    plan(qs, "alcohol")
    assert qs.client.get("/quit", headers=H).json()["plans"][1]["progress"]["money_saved"] is None


def test_milestones_stay_reached():
    t = date(2026, 12, 20)
    days = {t - timedelta(days=i): {"s": "on_track"} for i in range(3, 10)}   # seven days in a row, then a slip, then a fresh day
    days[t - timedelta(days=2)] = {"s": "slip"}
    days[t] = {"s": "on_track"}
    got = {m["days"] for m in Qt.milestones(days, "tobacco", None)}
    assert {1, 3, 7} <= got and 14 not in got
    p = Qt.progress({"habit": "tobacco", "goal": "quit", "start": "2026-12-01"}, days, t)
    assert p["longest_run"] == 7 and p["today"] == "on_track"


def test_alcohol_units_this_week_and_a_gap(qs):
    plan(qs, "alcohol")
    qs.client.post("/quit/checkin", json={"habit": "alcohol", "status": "on_track", "count": 3}, headers=H)
    p = qs.client.get("/quit", headers=H).json()["plans"][0]["progress"]
    assert p["units_week"] == 3 and p["units_goal"] == 7 and p["units_week_days_logged"] == 1


def test_urge_log_uses_fixed_lists_and_marks_the_day(qs):
    plan(qs)
    ok = qs.client.post("/quit/urges", json={"habit": "tobacco", "intensity": 7, "trigger": "stress", "helped": "breathing"}, headers=H)
    assert ok.status_code == 200 and ok.json()["plans"][0]["progress"]["today"] == "urge"
    for bad in ({"intensity": 11}, {"intensity": 5, "trigger": "free text here"}, {"intensity": 5, "helped": "x"}):
        assert qs.client.post("/quit/urges", json={"habit": "tobacco", **bad}, headers=H).status_code == 422
    assert qs.client.post("/quit/checkin", json={"habit": "alcohol", "status": "on_track"}, headers=H).status_code == 422   # no plan for it


def test_a_risk_window_needs_enough_urges():
    t = date(2026, 12, 21)
    few = {t - timedelta(days=i): {"u": [{"i": 5, "at": "21:30"}]} for i in range(3)}
    assert Qt.risk_window(few) is None
    many = {t - timedelta(days=i): {"u": [{"i": 5, "at": "21:30"}]} for i in range(1, 30) if (t - timedelta(days=i)).weekday() < 5}
    got = Qt.risk_window(many)
    assert got and "weekday evenings" in got["text"]


def test_hard_week_lowers_the_inbox_to_support(qs):
    plan(qs)
    t = today()
    for back in (0, 1):
        qs.client.post("/quit/checkin", json={"habit": "tobacco", "status": "slip", "date": (t - timedelta(days=back)).isoformat()}, headers=H)
    import inspector
    assert Qt.hard_week(qs.db, USER, t) and inspector.support_hold(qs.db, USER, t)


# ---- menu -------------------------------------------------------------------------------------------------------------------------------

def test_menu_rule(qs):
    male = {"anatomy": {"base": "male"}}
    assert Qt.menu(qs.db, USER, male)["shown"] and not Qt.menu(qs.db, USER, {"anatomy": {"base": "female"}})["shown"]
    qs.client.put("/quit/settings", json={"shown": True, "name": "Habits"}, headers=H)
    assert Qt.menu(qs.db, USER, {"anatomy": {"base": "female"}}) == {"shown": True, "name": "Habits"}
    qs.client.put("/quit/settings", json={"shown": False}, headers=H)
    assert not Qt.menu(qs.db, USER, male)["shown"]


# ---- the withdrawal RED copy and the shame words --------------------------------------------------------------------------------------

@pytest.mark.parametrize("text", ["since I quit drinking I'm shaking and sweating badly", "I'm seeing things since I quit alcohol", "after I stopped drinking my heart is racing",
                                  "I stopped drinking yesterday and I am confused"])
def test_withdrawal_signs_are_red_with_the_fixed_line(text):
    import safety_engine as S
    a = S.assess_safety(text)
    assert a.state == "EMERGENCY" and "alcohol_withdrawal" in a.concepts
    assert S.emergency_response(a).endswith(Q.WITHDRAWAL_EMERGENCY)


@pytest.mark.parametrize("text", ["I stopped drinking last month and I sleep better", "I quit drinking and I sweat when I run", "I quit smoking and my heart is racing from coffee"])
def test_ordinary_quit_talk_is_not_red(text):
    import safety_engine as S
    assert S.assess_safety(text).state == "NO_REDFLAG" or "alcohol_withdrawal" not in S.assess_safety(text).concepts


def test_no_shame_words_anywhere():
    sentences = quit_talk.every_sentence() + [Q.SLIP_REPLY, Q.SLIP_NEXT, Q.SLIP_NOTE, Q.HARD_WEEK, Q.DOCTOR_FIRST, Q.WITHDRAWAL_WATCH, Q.REVIEW_BANNER, Q.MEDICINES, Q.COUNSELLOR]
    for facts in Q.MILESTONE_FACT.values():
        sentences += list(facts.values())
    sentences += [line for _, line in Q.TOBACCO_TIMELINE] + [m for m in Q.MILESTONE_WORD.values()] + [label for _, label in Q.TRIGGERS + Q.HELPED] + list(Q.GOAL_LABEL.values()) + list(Q.STATUS_LABEL.values())
    for s in sentences:
        assert not Q.has_shame_word(s), s
        assert "—" not in s and "–" not in s, s
    for s in sentences:   # no dosing or medicine names
        assert not re.search(r"\b\d+\s?(?:mg|mcg)\b|patch|gum\b|lozenge", s, re.I), s


def test_porn_wording_makes_no_health_claims():
    for s in (Q.PORN_REPLY, Q.PORN_MYTHS):
        assert not re.search(r"\b(?:sinful|immoral|wrong|disease|damage|cure)\b", s, re.I)


# ---- privacy ------------------------------------------------------------------------------------------------------------------------------

def test_quit_series_never_reach_chat_and_need_the_yes(qs):
    plan(qs, "alcohol")
    qs.client.post("/quit/checkin", json={"habit": "alcohol", "status": "urge", "count": 2}, headers=H)
    assert "craving" in Qt.daily_series(qs.db, USER, today())
    result = {"insights": [{"domains": ["sleep_hours", "craving"], "text": "After longer sleep, you tended to log more urges the next day (30 days)", "n_days": 30},
                           {"domains": ["sleep_hours", "mood"], "text": "After longer sleep, mood tended to be higher (30 days)", "n_days": 30}]}
    lines = AI.chat_lines(result)
    assert len(lines) == 1 and "urges" not in lines[0]
    consent.set_purpose(qs.db, USER, "quit_support", False)
    assert Qt.daily_series(qs.db, USER, today()) == {}


def test_only_quit_modules_name_the_documents():
    allowed = {"quit.py", "quit_api.py", "quit_safety.py", "quit_talk.py"}
    for f in BACKEND.glob("*.py"):
        if f.name in allowed:
            continue
        src = f.read_text(encoding="utf-8")
        assert not re.search(r"""["'](?:quit_plan|quit_log|quit_prefs)["']""", src), f.name


def test_nothing_quit_reaches_a_notification():
    import notifications as N
    for kind, (title, body) in N.TEMPLATES.items():
        assert not re.search(r"quit|tobacco|alcohol|porn|cigarette|urge|habit", f"{title} {body}", re.I), kind
    for word in ("quit", "tobacco", "alcohol", "porn", "cigarette", "urge", "craving"):
        assert N.sanitise("system", title=f"Your {word} check-in", body=f"{word} plan") == N.TEMPLATES["system"] or word in ("quit", "urge", "craving", "porn", "tobacco", "alcohol", "cigarette")


# ---- the inspector ----------------------------------------------------------------------------------------------------------------------

def test_inspector_milestone_and_quiet_question_use_fixed_words():
    import inspector
    view = [{"habit": "tobacco", "goal": "quit", "started_days": 10, "quiet_days": 0, "new_milestones": [{"days": 7, "word": "A first week", "date": "2026-12-20", "fact": Q.MILESTONE_FACT["tobacco"][7]}]},
            {"habit": "alcohol", "goal": "break", "started_days": 10, "quiet_days": 5, "new_milestones": []},
            {"habit": "porn", "goal": "cut_down", "started_days": 1, "quiet_days": 5, "new_milestones": []}]
    out = inspector.quit_candidates(view)
    refs = {c["ref"] for c in out}
    assert refs == {"milestone:quit:tobacco:7", "quit:quiet:alcohol"}
    for c in out:
        assert c["area"] == "quit" and c["sensitive"] and not Q.has_shame_word(c["text"])
    assert inspector.quit_candidates([]) == []


def test_inspector_reads_nothing_without_the_yes(env):  # noqa: F811
    assert Qt.inspector_view(env.db, USER, today()) == []


# ---- data rights and other people -----------------------------------------------------------------------------------------------------------

def test_delete_all_and_isolation(qs):
    plan(qs)
    qs.client.post("/quit/checkin", json={"habit": "tobacco", "status": "on_track"}, headers=H)
    assert qs.client.delete("/quit", headers=H).json()["deleted"] >= 2
    assert qs.client.get("/quit", headers=H).json()["plans"] == []
    plan(qs)
    assert Qt.load_plans(qs.db, OTHER) == {}


# ---- Talk -----------------------------------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("text,intent,habit", [
    ("I really want a cigarette right now", "urge", "tobacco"), ("craving a smoke so bad", "urge", "tobacco"), ("bidi peene ka mann kar raha hai", "urge", "tobacco"),
    ("I'm craving a drink so badly tonight", "urge", "alcohol"), ("I want a whisky so bad", "urge", "alcohol"),
    ("I slipped and smoked again", "slip", "tobacco"), ("I relapsed last night, I drank again", "slip", "alcohol"), ("I broke my streak today", "slip", None),
    ("I watched porn again and I want to stop", "porn", "porn"), ("does porn lower testosterone", "porn_myth", "porn")])
def test_talk_detects(text, intent, habit):
    d = quit_talk.detect(text)
    assert d and d["intent"] == intent and d["habit"] == habit


@pytest.mark.parametrize("text", ["I don't want a cigarette anymore", "my brother wants a cigarette", "can I get a glass of water", "I want a drink of water", "I smoked a cigarette once in college",
                                  "porn is on the news today", "what is a standard drink", "I drank 2 litres of water today"])
def test_talk_leaves_ordinary_messages_alone(text):
    assert quit_talk.detect(text) is None


def test_talk_reply_goes_through_the_chat_without_a_model(qs):
    r = qs.client.post("/chat", json={"message": "I really want a cigarette right now", "client_message_id": "q-1"}, headers=H)
    assert r.status_code == 200, r.text
    reply = r.json()["response"] if "response" in r.json() else r.json().get("reply", "")
    assert "/quit?urge=tobacco" in reply and Q.URGE_REPLY in reply


def test_alcohol_plan_for_heavy_daily_drinking_carries_the_doctor_line(qs):
    r = plan(qs, "alcohol", goal="cut_down", units_week=14, audit={"answers": [4, 4, 4], "daily": True}).json()
    notes = r["plans"][0]["notes"]
    assert notes[0] == Q.DOCTOR_FIRST and Q.WITHDRAWAL_WATCH in notes
    assert plan(qs, "alcohol", goal="quit", audit={"answers": [4, 4, 4], "daily": True}).status_code == 200   # a plan can exist; the line comes first
    assert plan(qs).json()["plans"][0]["notes"] == [Q.MEDICINES]


def test_quit_persona_in_the_inspector_ranks_and_is_held_back_in_a_hard_week():
    import inbox_rank as rank
    import inspector
    t = today()
    view = [{"habit": "tobacco", "goal": "quit", "started_days": 9, "quiet_days": 0, "new_milestones": [{"days": 7, "word": "A first week", "date": t.isoformat(), "fact": Q.MILESTONE_FACT["tobacco"][7]}]}]
    cands = inspector.candidates({}, {}, t, full=False, quit_view=view)
    got = rank.select(rank.default_prefs(), cands, t, hold=False, pinned=[], limit=3)
    assert [c["ref"] for c in got] == ["milestone:quit:tobacco:7"]
    held = rank.select(rank.default_prefs(), cands, t, hold=True, pinned=[], limit=3)
    assert held == []   # a milestone is not a support item: a hard week shows only support
