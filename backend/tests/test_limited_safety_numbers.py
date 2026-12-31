"""M-001: a limited (no-model) reply still names 112 and Tele-MANAS when the message is about safety."""
from __future__ import annotations

import chat_limits
from chat_pipeline import analyze_turn


def test_quota_reply_for_self_chest_pain_names_112_and_tele_manas():
    MSG = "I have chest pain right now"
    turn = analyze_turn(MSG, [], mode=None)
    reply = chat_limits.with_safety_numbers(turn, chat_limits.USED_UP, MSG)
    assert "112" in reply and "14416" in reply


def test_quota_reply_for_friend_wanting_to_die_names_tele_manas():
    MSG = "my friend says she wants to die"
    turn = analyze_turn(MSG, [], mode=None)
    reply = chat_limits.with_safety_numbers(turn, chat_limits.USED_UP, MSG)
    assert "14416" in reply


def test_ordinary_message_gets_no_added_numbers():
    MSG = "I drank a glass of water"
    turn = analyze_turn(MSG, [], mode=None)
    assert chat_limits.with_safety_numbers(turn, chat_limits.USED_UP, MSG) == chat_limits.USED_UP


if __name__ == "__main__":
    test_quota_reply_for_self_chest_pain_names_112_and_tele_manas()
    test_quota_reply_for_friend_wanting_to_die_names_tele_manas()
    test_ordinary_message_gets_no_added_numbers()
    print("ok")
