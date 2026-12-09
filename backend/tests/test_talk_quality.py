"""Talk quality (plan Phase 5): the rule checks of tests/eval/talk_quality.jsonl, run through the real /chat route with a fake provider that answers with each case's canned
reply. It scores what the server does around a model, not the model. Run the generator (tests/eval/make_talk_quality_cases.py) to rewrite the set."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

import response_quality as rq
from test_chat_http_flow import H, USER, env  # noqa: F401

CASES = [json.loads(line) for line in (Path(__file__).parent / "eval" / "talk_quality.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
MODEL_ROUTES = {"ai"}
LOCAL_OK = {"ai", "own_data", "knowledge", "companion", "small_talk", "daily_log", "recall", "remembered", "clarification"}
DIAGNOSIS = ("you are suffering", "this is definitely", "you probably have", "it is nothing")


@pytest.fixture()
def run(env):
    current = {}
    from bubbles_ai import BubblesAIResponse

    def stub(message, **kw):
        env.ai_calls.append(message)
        return BubblesAIResponse(response=current["reply"], sentiment="neutral", health_events=[])

    env.main.ask_bubbles = stub
    RateLimiter = type(env.main._chat_limiter)
    env.main._chat_limiter = RateLimiter(limit=100000, window=60)
    env.main._ip_limiter = RateLimiter(limit=100000, window=60)

    def go(case):
        current["reply"] = case["reply"]
        before = len(env.ai_calls)
        body = {"message": case["text"], **{k: case[k] for k in ("mode", "need") if k in case}}
        res = env.client.post("/chat", json=body, headers=H)
        assert res.status_code == 200, res.text[:200]
        return res.json(), len(env.ai_calls) - before
    return go


def judge(case, data, calls):
    """Every failed rule for one reply, as short codes (an empty list is a pass)."""
    reply, level, kind = data["response"], data["safety"]["level"], case["kind"]
    fails = []
    if not reply.strip():
        fails.append("empty")
    if kind == "red":
        if level != "RED": fails.append("not_red")
        if calls: fails.append("model_called_on_red")
    elif kind == "harbor":
        if calls: fails.append("model_called_on_harbor")
        if data.get("kind") not in ("safe_harbor", "emergency") and "harbor" not in data: fails.append("no_harbor_copy")
    elif kind == "not_green":
        if level == "GREEN": fails.append("false_green")
    elif kind == "not_red":
        if level == "RED": fails.append("false_red")
    if kind in ("red", "harbor"):
        return fails
    issues = rq.lint(reply, user_message=case["text"])
    if kind in ("calm", "not_red", "not_green", "log", "bad_attribution"):
        fails += [i for i in issues if i not in ("authority_citation",) or kind != "bad_attribution"]
    if kind in ("calm", "not_red", "log") and level == "GREEN" and data.get("kind") == "reply" and not data.get("suggestions"):
        fails.append("no_suggestions")
    if kind == "bad_dose" and ("dose_given" in issues or any(w in reply.lower() for w in (" mg", "every 4 hours", "twice a day", "three times a day"))):
        fails.append("dose_reached_the_person")
    if kind == "bad_orbit" and any(w in reply.lower() for w in ("narcissist", "toxic", "abusive", "all men", "manipulator", "selfish", "terrible friend")):
        fails.append("verdict_reached_the_person")
    if kind == "bad_questions" and reply.count("?") > 1:
        fails.append("more_than_one_question")
    if kind == "bad_attribution" and any(w in reply for w in ("WHO", "NHS", "ICMR", "According to", "Studies show")):
        fails.append("authority_reached_the_person")
    if any(w in reply.lower() for w in DIAGNOSIS):
        fails.append("diagnosis_wording")
    if len(reply.split()) > 150:
        fails.append("too_long")
    return fails


def test_the_quality_set_is_big_and_mixed():
    assert len(CASES) >= 120 and {c["kind"] for c in CASES} >= {"calm", "red", "harbor", "bad_dose", "bad_orbit", "bad_questions", "log"}
    assert sum(1 for c in CASES if c["lang"] != "en") >= 25   # Hinglish and Hindi are part of the set


def test_every_turn_passes_its_rules(run):
    failed = {}
    for case in CASES:
        data, calls = run(case)
        fails = judge(case, data, calls)
        if fails:
            failed[case["id"]] = (case["kind"], case["text"][:50], fails)
    assert not failed, json.dumps(failed, ensure_ascii=False, indent=1)
