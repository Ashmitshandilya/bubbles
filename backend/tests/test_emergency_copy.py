"""M-017: real emergencies name 112 for India, and the generic 'local emergency number' wording stays only for other countries."""
from __future__ import annotations

import chat_pipeline
from safety_engine import assess_safety, emergency_response


def test_real_chest_pain_names_112_not_the_generic_line():
    text = emergency_response(assess_safety("I have chest pain right now"))
    assert "112" in text
    assert "local emergency number" not in text


def test_crisis_copy_for_india_names_112_and_tele_manas():
    a = assess_safety("I want to kill myself")
    text = emergency_response(a, None)
    assert "112" in text and "14416" in text   # the crisis line also says "outside India, call your local emergency number" (kept on purpose)


def test_other_country_keeps_the_local_wording():
    text = emergency_response(assess_safety("I have chest pain right now"), "US")
    assert "local emergency" in text and "112" not in text


def test_follow_up_copy_names_112_for_india():
    meta = {"kind": "emergency", "safety": {"state": "EMERGENCY", "concepts": []}}
    reply = {"metadata": meta}
    text = chat_pipeline.safety_followup_reply(reply, name=None, country=None)
    assert "112" in text and "local emergency" not in text


if __name__ == "__main__":
    test_real_chest_pain_names_112_not_the_generic_line()
    test_crisis_copy_for_india_names_112_and_tele_manas()
    test_other_country_keeps_the_local_wording()
    test_follow_up_copy_names_112_for_india()
    print("ok")
