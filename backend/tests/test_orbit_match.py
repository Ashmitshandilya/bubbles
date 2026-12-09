"""The local meaning matcher (orbit_match.py): it ranks the pattern cards by how close a message is to labelled examples, with no model and no download."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import orbit_knowledge
import orbit_match


def top(text):
    got = orbit_knowledge.cards_for(text, loose=True)
    return [c["id"] for c in got]


def test_a_paraphrase_with_none_of_the_signal_words_finds_its_card():
    assert "stonewalling" in top("after we argue he stops answering me and acts like I am not in the room for days")


def test_hinglish_and_devanagari_are_matched():
    assert top("wo mujhse baat hi nahi karta jab hum ladte hain, din din tak chup rehta hai")
    assert top("वो झगड़े के बाद कई दिन तक चुप रहता है और मुझसे बात नहीं करता")


def test_small_talk_matches_no_card():
    for text in ("what should I cook for dinner tonight", "my knee hurts when I climb stairs", "thanks"):
        assert top(text) == []


def test_scores_are_between_zero_and_one_and_unknown_cards_never_appear():
    got, nothing = orbit_match.scores("he never helps with housework and I carry everything")
    assert got and all(0.0 <= v <= 1.0 for v in got.values()) and 0.0 <= nothing <= 1.0
    assert max(got, key=got.get) == "mental_load_chores"
    assert set(got) == {c["id"] for c in orbit_knowledge.cards()}


def test_strict_matching_is_words_only_and_the_loose_path_adds_meaning():
    text = "after we argue he stops answering me and acts like I am not in the room for days"
    assert len(orbit_knowledge.cards_for(text, loose=True)) >= len(orbit_knowledge.cards_for(text))
