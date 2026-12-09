"""The soft-start checker (soft_start.py): where a draft may land hard, in the person's own words, with no model and no score."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

import soft_start


def codes(text):
    return [f["code"] for f in soft_start.check(text)["flags"]]


@pytest.mark.parametrize("text,code", [
    ("You always ignore me", "absolute"),
    ("You never listen to a word I say", "absolute"),
    ("you're so selfish", "blame"),
    ("you are pathetic", "contempt"),
    ("fine, whatever", "sarcasm"),
    ("Reply right now or else", "ultimatum"),
    ("If you don't reply I'm done", "ultimatum"),
    ("tum hamesha mujhe ignore karte ho", "absolute"),
])
def test_each_pattern_is_found(text, code):
    assert code in codes(text)


@pytest.mark.parametrize("text", [
    "I felt lonely when the plans changed. Could we talk tonight?",
    "I'm done with the dishes, want some tea?",
    "When you came home late I felt worried, because I need to know you are safe. Would you text me next time?",
    "Thank you for yesterday, it meant a lot.",
])
def test_a_plainly_gentle_message_gets_no_flags(text):
    result = soft_start.check(text)
    assert result["flags"] == [] and result["tone"] == "gentle"


def test_the_flag_spans_point_at_the_persons_own_words():
    text = "Honestly you always ignore me."
    flag = soft_start.check(text)["flags"][0]
    assert text[flag["start"]:flag["end"]].lower() == flag["text"].lower()
    assert flag["tip"]


def test_tone_is_said_in_words_never_as_a_number():
    for text in ("hello", "you always ignore me", "you're so selfish, whatever"):
        result = soft_start.check(text)
        assert result["tone"] in ("gentle", "sharp", "harsh")
        assert not any(isinstance(v, (int, float)) and not isinstance(v, bool) for k, v in result.items() if k not in ("flags",))


def test_shouting_counts_and_empty_text_is_gentle():
    assert soft_start.check("WHY DO YOU NEVER LISTEN")["tone"] == "harsh"
    assert soft_start.check("")["flags"] == []
