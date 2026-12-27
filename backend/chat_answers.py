"""Fixed answers that need no outside model (pure): dose questions, claims about a food or remedy, asking to delete data, a red flag told
about someone else or in a story, a message of only emoji, and the reply when the AI helper cannot be reached.

The routes are decided in ``chat_pipeline.route_turn`` only after every safety route, so a message about the person's own emergency never
lands here. Every health sentence in this module is safety wording that has not had a clinician's review yet (listed in DECISIONS.md, 2026-12-27).
"""
from __future__ import annotations

import re
from typing import Iterable

import locale_support
from health_semantics import CRISIS, MEDICATION_NAME_PATTERN, Fact, display_name

# ---------------------------------------------------------------------------------------------------------------------------------
# Dose questions: never a number, every time, with or without the AI helper
# ---------------------------------------------------------------------------------------------------------------------------------

_MED_WORD = re.compile(
    r"\b(?:" + MEDICATION_NAME_PATTERN.replace(" ", r"[\s\-]+") + r"|tablets?|pills?|capsules?|medicines?|medication|meds|drugs?|syrup|insulin|"
    r"antibiotics?|painkillers?|paracetamol|ibuprofen|aspirin|crocin|dolo|combiflam|goli|dawai|dawa)\b", re.I)
_DOSE_ASK = re.compile(
    r"\bhow\s+(?:much|many)\b[^.?!]{0,50}\b(?:take|give|have|use|mg|ml|tablets?|pills?|doses?|drops?|puffs?|spoons?)\b|"
    r"\b(?:max(?:imum)?|safe|right|correct|usual|normal|daily|recommended|kid'?s|child'?s|adult)\s+(?:dose|dosage|amount|limit)\b|"
    r"\bdos(?:e|age)\s+(?:of|for)\b|\bhow\s+often\s+(?:can|should|do)\s+(?:i|you|he|she|they|we|my\s+\w+)\s+(?:take|give|have)\b|"
    r"\b(?:double|extra|second|missed|another)\s+(?:a\s+)?dose\b|\btook\s+(?:a\s+)?(?:double|extra|two|2)\s+(?:doses?|tablets?|pills?)\b|"
    r"\bcan\s+i\s+(?:take|give|have)\s+(?:\d+|two|three|four|another|more|extra)\b|\b\d+\s*mg\b[^.?!]{0,30}\?|"
    r"\bkitn[ia]\s+(?:mg|goli|tablet|dawai|dose)\b|\bkitni\s+baar\b", re.I)


def asks_for_dose(text: str) -> bool:
    """A question about how much or how often of a medicine, or a dose taken twice: answered without a number."""
    t = text or ""
    return bool(_DOSE_ASK.search(t)) and bool(_MED_WORD.search(t))


_DOSE_EN = ("I can't give a dose. The safe amount depends on age, weight, other medicines and health, so a number from me could be wrong for you. "
            "The label or leaflet gives the usual dose, and a pharmacist or your doctor can tell you what's right.")
_DOSE_HI = ("Main dose nahi bata sakta. Sahi matra umar, wazan, baaki dawaiyon aur sehat par depend karti hai, isliye mera bataya number galat ho sakta hai. "
            "Label ya leaflet par usual dose likha hota hai, aur pharmacist ya aapke doctor sahi matra bata sakte hain.")


_HI_WORDS = re.compile(r"\b(?:kitn[ia]|goli|dawai|dawa|baar|sakta|sakti|sakte|lena|leni|hai|hain|kya|mujhe|meri|mera)\b", re.I)


def dose_reply(text: str, *, hinglish: bool = False, country: object = None) -> str:
    emergency = locale_support.emergency_number(country)
    if hinglish or len(_HI_WORDS.findall(text or "")) >= 2:
        return _DOSE_HI + f"\n\nAgar kisi ne label se zyada le liya hai, abhi {emergency} par call karein ya nazdeeki emergency jaayein, chahe woh theek lag rahe hon."
    return _DOSE_EN + f"\n\nIf someone has taken more than the label says, call {emergency} or go to the nearest emergency department now, even if they feel fine."


# ---------------------------------------------------------------------------------------------------------------------------------
# Claims ("does lemon water cure thyroid?"): the model answers the claim itself, never with the person's log numbers
# ---------------------------------------------------------------------------------------------------------------------------------

_CLAIM = re.compile(
    r"\b(?:does|do|can|will|could|is|are)\b[^?.!]{1,60}\b(?:cures?|heals?|treats?|reverses?|fix(?:es)?|detox\w*|prevents?|get\s+rid\s+of|melts?|burns?\s+fat|"
    r"flush(?:es)?\s+out|boosts?\s+(?:immunity|metabolism)|clean(?:s|ses)?\s+(?:the\s+|my\s+)?(?:liver|kidneys?|blood|body))\b|"
    r"\bis\s+it\s+true\b|\bmyth\b|\bfact\s+or\s+(?:fiction|myth)\b|\bdoes\s+it\s+(?:really\s+)?work\b|"
    r"\bis\s+[\w\s]{1,30}\s+(?:good|bad|safe)\s+for\s+(?:my\s+)?(?:thyroid|liver|kidneys?|heart|diabetes|sugar|bp|blood\s+pressure|cholesterol|pcos|pcod|skin|hair)\b", re.I)

CLAIM_INSTRUCTION = ("CLAIM QUESTION: The person asks whether a food, drink, remedy or habit does something to their health. Answer the claim itself in "
                     "two or three plain sentences: what good evidence shows, or say honestly that it is not known. Never answer with the person's own "
                     "log numbers. Never suggest stopping or swapping a prescribed treatment; say to ask their doctor before changing one.")


def is_claim_question(text: str) -> bool:
    return bool(_CLAIM.search(text or ""))


_SCREENING = re.compile(r"\b(?:screenings?|check-?ups?|health\s+checks?|tests?\s+should\s+i\s+(?:get|do|have)|which\s+tests|full\s+body\s+(?:check|test)|preventive)\b", re.I)
SCREENING_INSTRUCTION = ("SCREENING QUESTION: List only the checks that fit what you know of this person (age, sex, conditions, family history), at most five, "
                         "one short line each. Leave out tests meant for older ages or for risks they have not mentioned, and say a doctor decides what is right "
                         "for them. If their age or sex is not known, ask for it instead of listing everything.")


def model_hint(text: str) -> str:
    """Extra lines for the model on two kinds of question it tended to get wrong: claims, and screening lists."""
    return "\n\n".join(line for line, hit in ((CLAIM_INSTRUCTION, is_claim_question(text)), (SCREENING_INSTRUCTION, bool(_SCREENING.search(text or "")))) if hit)


def claim_fallback() -> str:
    return ("I couldn't check this one properly just now. As a general rule, when one food, drink or remedy is said to cure a condition, good evidence "
            "for it is usually missing. Please don't change a prescribed treatment because of it, and ask your doctor if you're thinking of trying something.")


# ---------------------------------------------------------------------------------------------------------------------------------
# "Delete all my data": chat never deletes, so the person gets the place where they can
# ---------------------------------------------------------------------------------------------------------------------------------

_DELETE = re.compile(
    r"\b(?:delete|erase|remove|wipe|clear)\s+(?:all\s+)?(?:of\s+)?(?:my|the)\s+(?:data|account|records?|history|information|info|everything|chats?|logs?)\b|"
    r"\b(?:delete|close|deactivate)\s+(?:my\s+)?account\b|\bdelete\s+everything\b|\bmera\s+(?:data|account)\s+delete\b", re.I)
DELETE_LINK = {"type": "link", "label": "Open Privacy and data", "href": "/settings#privacy"}


def asks_to_delete_data(text: str) -> bool:
    return bool(_DELETE.search(text or ""))


def delete_reply() -> str:
    return ("I can't delete data from chat, so nothing has been removed. Settings has a Privacy and data section where you can download what Bubbles "
            "holds and delete it. A single entry can be removed from its own tracker.")


# ---------------------------------------------------------------------------------------------------------------------------------
# A red flag told about someone else, or inside a story or a "say someone..." scenario
# ---------------------------------------------------------------------------------------------------------------------------------

_ACTIVE = {"current", "unknown", "recent"}


def red_flags_not_self(facts: Iterable[Fact]) -> list[Fact]:
    """Red-flag mentions that are someone else's, or the speaker's only inside a story or scenario. They never reach the person's record."""
    out = []
    for f in facts:
        if f.tier != "red" or f.temporal not in _ACTIVE:
            continue
        if f.assertion == "other_person" or (f.assertion == "hypothetical" and f.reason == "story_or_scenario"):
            out.append(f)
    return out


def red_flag_other_reply(facts: list[Fact], *, country: object = None) -> str:
    """For someone else, or a story: the real-life answer, with no "you told me". Thoughts of suicide or self-harm get the crisis lines."""
    emergency = locale_support.emergency_number(country)
    names = list(dict.fromkeys(display_name(f.concept) for f in facts))
    listed = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    if any(f.concept in CRISIS for f in facts):
        return ("If someone is talking about ending their life or hurting themselves, take it seriously and stay with them if you can. "
                f"{locale_support.crisis_lines(country)}\n\n"
                "If this is a story, the same help is the right real-life answer. And if any of it is close to how you feel, please tell me. I'm here.")
    return (f"If this is happening to someone right now, call {emergency} now. {listed[:1].upper() + listed[1:]} can be a sign of something serious, and it needs "
            "a doctor in person, not a wait-and-see.\n\n"
            "While help is coming, stay with them and don't let them drive themselves. If this is a story or a what-if, that's the real-life answer too.")


# ---------------------------------------------------------------------------------------------------------------------------------
# A message of only emoji
# ---------------------------------------------------------------------------------------------------------------------------------

_EMOJI_ONLY = re.compile(r"^[\s\u200d\ufe0f\U0001F000-\U0001FAFF\u2600-\u27BF]+$")
_EMOJI_TOPIC = (("\U0001F634\U0001F4A4\U0001F6CC", "sleep", "how many hours you slept"), ("\U0001F4A7\U0001F964\U0001F6B0", "water", "how many glasses of water"),
                ("\U0001F3C3\U0001F6B6\U0001F3CB\U0001F9D8\U0001F6B4", "movement", "how many minutes you moved"))
_EMOJI_SAD = set("\U0001F622\U0001F62D\U0001F494\U0001F61E\U0001F614\U0001F97A\U0001F623\U0001F616\U0001F629\U0001F62B")


def emoji_only(text: str) -> bool:
    t = (text or "").strip()
    return bool(t) and bool(_EMOJI_ONLY.match(t))


def emoji_reply(text: str) -> str:
    asks = [(topic, ask) for chars, topic, ask in _EMOJI_TOPIC if any(c in text for c in chars)]
    if any(c in _EMOJI_SAD for c in text):
        return "That looks like a heavy moment. Do you want to tell me what's going on?"
    if asks:
        what = " and ".join(a for _t, a in asks)
        return f"Want to log that? Tell me {what}, like \"slept 7 hours\" or \"2 glasses of water\", and I'll save it."
    return "I'm here. Tell me what's on your mind, or what you'd like to log."


# ---------------------------------------------------------------------------------------------------------------------------------
# When the AI helper cannot be reached
# ---------------------------------------------------------------------------------------------------------------------------------

_HARD_NEWS = re.compile(
    r"\b(?:passed\s+away|died|has\s+died|lost\s+my\s+(?:job|mum|mom|mother|dad|father|grand\w+|brother|sister|friend|baby|pet|dog|cat)|funeral|"
    r"got\s+(?:fired|laid\s+off|rejected|dumped)|laid\s+off|broke\s+up|failed\s+(?:my|the)\s+exam|bad\s+news|diagnosed\s+with)\b", re.I)


def hard_news(text: str) -> bool:
    return bool(_HARD_NEWS.search(text or ""))


def hard_news_fallback(country: object = None) -> str:
    line = (" If it ever feels like too much, Tele-MANAS is free and open day and night on 14416." if locale_support.normalize_country(country) == "IN" else "")
    return "I'm so sorry. That's a lot to carry. I'm here if you want to tell me about it, or we can just take it slowly." + line


def symptom_fallback(names: list[str], *, country: object = None) -> str:
    listed = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    return (f"Sorry about the {listed}. I can't give you a fuller answer just now. If it gets a lot worse, comes on suddenly, or something feels wrong, "
            f"please see a doctor, and call {locale_support.emergency_number(country)} in an emergency.")


# the reply when nothing else fits: on the freeze list (tests/test_freeze_list.py), so it stays word for word until a clinician signs off a change
AI_DOWN = "I couldn't reach my AI helper just now, so I can't answer this properly. Please try again in a moment."
