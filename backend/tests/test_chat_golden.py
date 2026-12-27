"""The chat golden set (tests/eval/chat_golden_cases.jsonl): Muse's Round 3 and all 31 Round 4 test prompts, plus regressions found while fixing them.

For each message, through the real pipeline with no model: the route, what is saved on its own and what is only asked about (Save / Skip), the words of a
fixed reply, and the reply when the AI helper cannot be reached. The record-integrity rule is the one that matters most: a story, a question, a plan,
someone else's symptom or a request to forget saves nothing and offers nothing.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import chat_answers  # noqa: E402
import chat_pipeline as cp  # noqa: E402
import event_policy  # noqa: E402

CASES = [json.loads(line) for line in (Path(__file__).parent / "eval" / "chat_golden_cases.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
NOW = datetime(2026, 12, 27, 9, 0, tzinfo=timezone.utc)


def _turn(text: str) -> cp.Turn:
    return cp.analyze_turn(text, [], now=NOW)


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_route_and_what_is_saved(case):
    turn = _turn(case["text"])
    if "route" in case:
        assert turn.route == case["route"], f"{case['id']}: routed to {turn.route}"
    if "not_route" in case:
        assert turn.route != case["not_route"], f"{case['id']}: routed to {turn.route}"
    events = cp.build_rule_events(turn, "m1", now=NOW)
    auto, ask = event_policy.split(events)
    assert sorted(e["event_type"] for e in auto) == sorted(case["saves"]), f"{case['id']}: saved {[e['extracted_data'] for e in auto]}"
    assert sorted(e["event_type"] for e in ask) == sorted(case["asks"]), f"{case['id']}: asked about {[e['extracted_data'] for e in ask]}"


@pytest.mark.parametrize("case", [c for c in CASES if c.get("reply_has") or c.get("reply_lacks")], ids=lambda c: c["id"])
def test_fixed_reply_words(case):
    turn = _turn(case["text"])
    saved = len(case["saves"]) > 0
    reply = cp.deterministic_reply(turn, name="Sushu", saved_events=int(saved), confirmed=int(saved), ask_note="")
    for words in case.get("reply_has", []):
        assert words in reply, f"{case['id']}: {words!r} not in {reply!r}"
    for words in case.get("reply_lacks", []):
        assert words not in reply, f"{case['id']}: {words!r} in {reply!r}"


@pytest.mark.parametrize("case", [c for c in CASES if c.get("fallback_has")], ids=lambda c: c["id"])
def test_a_real_answer_when_the_ai_helper_is_down(case):
    """A claim, hard news, a feeling or a symptom still gets a real reply; only a message with none of these gets the plain "try again" line."""
    turn = _turn(case["text"])
    reply = cp.ai_failed_reply(turn, name="Sushu", saved_events=0)
    assert reply and "AI helper" not in reply
    for words in case.get("fallback_has", []):
        assert words in reply, f"{case['id']}: {words!r} not in {reply!r}"


@pytest.mark.parametrize("case", [c for c in CASES if c.get("hint")], ids=lambda c: c["id"])
def test_claims_and_screening_lists_get_their_model_line(case):
    assert f"{case['hint']} QUESTION" in chat_answers.model_hint(case["text"])


def test_a_model_proposal_without_its_amount_or_from_long_ago_is_dropped():
    class Ev:
        def __init__(self, event_type, data, confidence=0.9):
            self.event_type, self.extracted_data, self.confidence = event_type, data, confidence

    turn = _turn("2 glass paani piya and I had asthma as a child")
    kept = cp.reconcile_ai_events([Ev("hydration", {"name": "water"}), Ev("mood", {"name": "mood"}), Ev("medical_condition", {"name": "asthma"})],
                                  turn, [], "m1", now=NOW)
    assert kept == []


def test_saying_not_to_save_keeps_everything_out():
    turn = _turn("slept 5 hours and I have a headache, don't save it")
    assert cp.build_rule_events(turn, "m1", now=NOW) == []
