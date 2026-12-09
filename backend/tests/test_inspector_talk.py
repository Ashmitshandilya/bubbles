"""What the daily inspector does with Heart-to-heart (plan 7.8): one follow-up after a hard talk, and a recurring pattern as an insight."""
from __future__ import annotations

import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
for p in (str(BACKEND), str(BACKEND / "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import consent  # noqa: E402
import doc_store  # noqa: E402
import inspector  # noqa: E402
import thread_note  # noqa: E402
from fake_db import FakeDB, grant_consent  # noqa: E402

U1 = "00000000-0000-0000-0000-000000000001"
NOW = datetime.now(timezone.utc).replace(hour=19, minute=0, second=0, microsecond=0)
TODAY = NOW.date()


@pytest.fixture()
def db(monkeypatch):
    monkeypatch.setenv("BUBBLES_DOC_SIGNING_KEY", "inspector-test-key")
    consent._cache.clear()
    return FakeDB({"t1": U1})


def talk(cid="conv_one_12345", due=None, state="open", role="partner", **extra):
    return {"conversation_id": cid, "role": role, "mode": "orbit", "follow": {"state": state, "due": (due or TODAY).isoformat()}, **extra}


def test_a_follow_up_is_asked_on_the_due_day_and_for_two_days_after():
    assert [c["ref"] for c in inspector.talk_follow_candidates([talk(due=TODAY)], TODAY)] == ["talk_follow:conv_one_12345"]
    assert inspector.talk_follow_candidates([talk(due=TODAY - timedelta(days=2))], TODAY)
    assert inspector.talk_follow_candidates([talk(due=TODAY - timedelta(days=3))], TODAY) == []
    assert inspector.talk_follow_candidates([talk(due=TODAY + timedelta(days=1))], TODAY) == []


def test_a_follow_up_is_never_asked_when_asked_already_or_switched_off():
    assert inspector.talk_follow_candidates([talk(state="asked")], TODAY) == [] and inspector.talk_follow_candidates([talk(state="off")], TODAY) == []


def test_the_follow_up_is_a_question_that_names_a_role_and_never_a_name_or_a_quote():
    c = inspector.talk_follow_candidates([talk()], TODAY)[0]
    assert c["text"] == "How did the talk with your partner go?" and c["kind"] == "question" and c["area"] == "orbit" and c["support"]
    assert [o["id"] for o in c["ask"]["options"]] == ["better", "harder", "not_yet", "off"]


def test_only_one_follow_up_a_day():
    both = [talk("conv_aaaaaaaa", due=TODAY - timedelta(days=1)), talk("conv_bbbbbbbb", due=TODAY)]
    assert len(inspector.talk_follow_candidates(both, TODAY)) == 1


def threads(n, card="same_fight_again", mode="orbit"):
    return [{"conversation_id": f"conv_{i:08d}", "mode": mode, "updated": (NOW - timedelta(days=i + 1)).isoformat(), "cards": [card]} for i in range(n)]


def test_a_pattern_needs_three_talks_and_the_yes_and_is_a_look_together():
    assert inspector.pattern_candidates(threads(2), TODAY, True) == []
    assert inspector.pattern_candidates(threads(3, mode="talk"), TODAY, True) == []
    assert inspector.pattern_candidates(threads(3), TODAY, False) == []
    c = inspector.pattern_candidates(threads(3), TODAY, True)[0]
    assert c["kind"] == "insight" and c["ref"] == "pattern:same_fight_again" and "three of your Heart-to-hearts" in c["text"]
    assert c["ask"]["options"][0]["href"] == "/orbit/talk" and not c["support"]


def save_talk(db, cid, **state):
    doc_store.put(db, U1, thread_note.KIND, cid, state)


def test_end_to_end_a_hard_talk_is_asked_about_once_and_the_answer_is_kept(db):
    grant_consent(db, U1, "health_memory_from_chat")
    save_talk(db, "conv_one_12345", mode="orbit", role="partner", cards=[], follow={"state": "open", "due": TODAY.isoformat()}, updated=NOW.isoformat())
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    items = inspector.read(db, U1, TODAY.isoformat())
    follow = next(i for i in items if i["text"] == "How did the talk with your partner go?")
    assert thread_note.load(db, U1, "conv_one_12345")["follow"]["state"] == "asked"
    reply = inspector.respond(db, U1, follow["id"], "answer", "not_yet", now=NOW, tz=0)
    again = thread_note.load(db, U1, "conv_one_12345")["follow"]
    assert reply["reply"] and again["state"] == "open" and again["due"] == (TODAY + timedelta(days=2)).isoformat()


def test_off_stops_the_follow_up_for_good(db):
    grant_consent(db, U1, "health_memory_from_chat")
    save_talk(db, "conv_one_12345", mode="orbit", role="partner", cards=[], follow={"state": "open", "due": TODAY.isoformat()}, updated=NOW.isoformat())
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    follow = next(i for i in inspector.read(db, U1, TODAY.isoformat()) if i["text"].startswith("How did the talk"))
    inspector.respond(db, U1, follow["id"], "answer", "off", now=NOW, tz=0)
    assert thread_note.load(db, U1, "conv_one_12345")["follow"] == {"state": "off"}


def test_the_pattern_item_needs_the_chat_yes_end_to_end(db):
    for i in range(3):
        save_talk(db, f"conv_{i:08d}", mode="orbit", cards=["same_fight_again"], updated=(NOW - timedelta(days=i + 1)).isoformat())
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    assert not [i for i in inspector.read(db, U1, TODAY.isoformat()) if "Heart-to-hearts this month" in i["text"]]


def test_with_the_yes_the_pattern_item_appears_and_names_no_one(db):
    grant_consent(db, U1, "health_memory_from_chat")
    for i in range(3):
        save_talk(db, f"conv_{i:08d}", mode="orbit", cards=["same_fight_again"], updated=(NOW - timedelta(days=i + 1)).isoformat())
    inspector.inspect(db, U1, now=NOW, stage="full", tz=0)
    found = [i for i in inspector.read(db, U1, TODAY.isoformat()) if "Heart-to-hearts this month" in i["text"]]
    assert len(found) == 1 and found[0]["kind"] == "insight"
