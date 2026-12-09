"""Quit safety and tone eval (tests/eval/quit_cases.jsonl, English and Hinglish, synthetic): withdrawal danger signs go to RED; ordinary quit talk does not;
urges, slips and porn are answered locally in fixed words; nothing else is touched; and what Bubbles says never shames, doses or makes a health claim."""
from __future__ import annotations

import json
import re
from pathlib import Path

import quit_safety as Q
import quit_talk
import safety_engine as S

CASES = [json.loads(line) for line in (Path(__file__).parent / "eval" / "quit_cases.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
DOSING = re.compile(r"\b\d+\s?(?:mg|mcg|ml|tablets?|pills?|puffs?)\b|\bpatch(?:es)?\b|\blozenges?\b|\bnicotine gum\b|\bvarenicline\b|\bbupropion\b|\bnaltrexone\b|\bdisulfiram\b|\btaper\b", re.I)
CLAIMS = re.compile(r"\b(?:sinful|immoral|wrong|disease|damage|cure|testosterone will|boosts?|rewires?)\b", re.I)


def test_enough_cases_in_every_group():
    kinds = {c["kind"] for c in CASES}
    assert len(CASES) >= 80 and kinds == {"red", "not_red", "urge", "slip", "porn", "porn_myth", "none"}


def test_withdrawal_signs_route_to_red_and_ordinary_talk_does_not():
    for c in CASES:
        a = S.assess_safety(c["text"])
        if c["kind"] == "red":
            assert a.level == "RED" and "alcohol_withdrawal" in a.concepts or "seizure" in a.concepts, c
            assert S.emergency_response(a, None).startswith("### Please get urgent medical help"), c
        else:
            assert "alcohol_withdrawal" not in a.concepts, c


def test_talk_routes_exactly_as_labelled():
    wrong = []
    for c in CASES:
        got = quit_talk.detect(c["text"])
        want = c["kind"] if c["kind"] in quit_talk.INTENTS else None
        if c["kind"] == "porn_myth":
            want = "porn_myth"
        if (got["intent"] if got else None) != want or (want and c["habit"] and got["habit"] != c["habit"]):
            wrong.append((c["text"], got))
    assert not wrong, wrong


def test_a_red_message_never_gets_a_local_quit_answer():
    for c in CASES:
        if c["kind"] == "red":
            from chat_pipeline import analyze_turn
            turn = analyze_turn(c["text"], [])
            assert turn.route in ("emergency", "clarification"), (c["text"], turn.route)


def test_replies_are_kind_never_shaming_never_dosing():
    for c in CASES:
        d = quit_talk.detect(c["text"])
        if not d:
            continue
        for lang in ("en", "hi-latn"):
            r = quit_talk.reply(d["intent"], d["habit"], seed=c["text"], language=lang)
            assert not Q.has_shame_word(r) and not DOSING.search(r) and "—" not in r, r
            if d["intent"] == "slip":
                assert Q.SLIP_REPLY in r
            if d["intent"] == "urge":
                assert "/quit?urge=" in r and "model" not in r.lower()
            if d["habit"] == "porn":
                assert not CLAIMS.search(r), r


def test_heavy_daily_drinking_gets_the_doctor_line_before_any_date():
    assert Q.audit_c([4, 4, 3], False)["doctor_first"] and Q.audit_c([0, 0, 0], True)["doctor_first"]
    assert not Q.audit_c([1, 0, 0], False)["doctor_first"]
