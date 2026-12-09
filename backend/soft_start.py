"""The soft-start check for the draft studio (plan 7.6): what a message to someone close is likely to do before it is sent. No model, no network, nothing stored.

A message that begins with blame, a sweeping "you always" or "you never", mockery, sarcasm, a demand or an ultimatum tends to make the other person defend
themselves instead of listen. ``check`` marks those places in the person's own words, says why in plain words, and offers the frame that works better:
*"When ... I felt ... because I need ... Would you ...?"* (an observation, a feeling, a need, a request).

It never judges the other person, never gives a score (a tone is said in words: Gentle, A little sharp, Harsh), and never rewrites the message by itself; the person
decides. English, Roman Hindi (Hinglish) and Devanagari are read. Spans point into the text exactly as typed, so the screen can underline them.

Used by ``POST /orbit/soft-start`` (live highlights) and by ``orbit.cooldown`` (a rewrite is checked by the same rules before it is shown).
"""
from __future__ import annotations

import re
from typing import Any

FRAME = {"en": "When ... happened, I felt ... because I need ... Would you be willing to ...?",
         "hinglish": "Jab ... hua, mujhe ... laga, kyunki mujhe ... chahiye. Kya tum ... kar sakte ho?"}

#: code -> (weight, pattern, plain tip). Weight 3 is harsh on its own, 2 and 1 add up.
_ABSOLUTE = r"(?:you|tum|tu|aap)\s+(?:always|never|hamesha|kabhi\s+nahi|kabhi\s+nahin|kabhi\s+bhi\s+nahi|har\s+baar)\b|\b(?:hamesha|har\s+baar)\s+(?:tum|tu|aap)\b|\byou\s+(?:always|never)\b|(?:तुम|तू|आप)\s+(?:हमेशा|कभी\s+नहीं|हर\s+बार)"
_BLAME_OPEN = (r"^\s*(?:why\s+(?:do|did|are|would|can'?t|won'?t|don'?t)\s+you|what(?:'?s| is)\s+wrong\s+with\s+you|how\s+(?:could|dare)\s+you|you(?:'re|\s+are)\s+(?:so|such|the\s+reason|the\s+one|being)|"
               r"it(?:'?s| is)\s+(?:all\s+)?your\s+fault|because\s+of\s+you|this\s+is\s+(?:all\s+)?your\s+fault|tumhari\s+(?:wajah|galti)|tum\s+hi\s+ho|tumne\s+(?:hi|kabhi)|tum\s+(?:kyun|kyu)\s|"
               r"kya\s+(?:problem|dikkat)\s+hai\s+tumhe|तुम्हारी\s+(?:वजह|गलती)|तुम\s+ही\s+हो)")
_CONTEMPT = (r"\b(?:idiot|stupid|useless|pathetic|loser|worthless|moron|clown|shameless|selfish|heartless|disgusting|trash|dumb|joke|"
             r"bewakoof|bevakoof|nikamma|nikammi|gadha|gadhi|besharam|pagal|ghatiya|kamina|kamini|bekaar|badtameez|nalayak|chhapri)\b|\b(?:grow\s+up|get\s+a\s+life|what\s+a\s+joke|you(?:'re|\s+are)\s+nothing|"
             r"you\s+make\s+me\s+sick|shut\s+up|get\s+lost|go\s+away|i\s+hate\s+you|sick\s+of\s+you|you\s+ruin\s+everything|ruin\s+everything\s+you\s+touch|you\s+don'?t\s+deserve\s+me|"
             r"(?:you(?:'re|\s+are)\s+)?(?:acting|being)\s+(?:crazy|insane|stupid|ridiculous)|(?:you(?:'re|\s+are)\s+)?(?:hopeless|impossible\s+to\s+be\s+with)|wish\s+i\s+(?:never|had\s+never)\s+met\s+you|waste\s+of\s+(?:my\s+)?time|fine,?\s+be\s+that\s+way|see\s+if\s+i\s+care|"
             r"you\s+never\s+cared(?:\s+anyway)?|liar)\b|(?:बेवकूफ|निकम्मा|निकम्मी|गधा|बेशर्म|पागल|घटिया|कमीना|बदतमीज|नालायक)")
_SARCASM = (r"\b(?:oh|yeah|sure|wow|ha|haha|well)[\s,.!]*(?:sure|right|great|nice|perfect|wonderful|thanks|brilliant|genius|lovely)\b|\bthanks\s+for\s+nothing\b|\breal\s+mature\b|\bhow\s+nice\s+for\s+you\b|\bgood\s+for\s+you\b[.!]*\s*$|"
            r"\bwhatever\b[.!]*\s*$|\bcongratulations\b[^.?!]{0,20}\byou\s+(?:did|won|ruined)\b|\bwaah\s+(?:kya|bahut)\b|\bbahut\s+(?:accha|achha)\s+kiya\b|\bshabaash\b|\bwah\s+wah\b|\bbohot\s+badhiya\b")
_DEMAND = (r"\byou\s+(?:have\s+to|must|need\s+to|better|had\s+better|are\s+going\s+to)\b|\bdo\s+it\s+(?:now|right\s+now)\b|\bi\s+(?:demand|order)\b|\btumhe\s+(?:karna\s+hi\s+padega|karna\s+padega|aana\s+hi\s+padega|bolna\s+hi\s+padega)\b|"
           r"\babhi\s+(?:ke\s+abhi\s+)?(?:bolo|karo|batao)\b|तुम्हें\s+करना\s+(?:ही\s+)?पड़ेगा")
_ULTIMATUM = (r"\b(?:or\s+else|or\s+i(?:'?ll|\s+will)\s+(?:leave|go|quit|tell|end)|if\s+you\s+(?:don'?t|do\s+not|ever)\b[^.?!]{0,60}\bi(?:'?ll|\s+will)\s+(?:leave|go|end|never|tell|quit)|last\s+chance|last\s+time|(?:if|either)\b[^.?!]{0,60}\b(?:we(?:'re|\s+are)|i(?:'m|\s+am))\s+(?:finished|through|over|walking\s+out|leaving)|don'?t\s+ever\s+(?:speak|talk|text|call)\s+to\s+me\s+again|tumse\s+khatam|if\s+you\s+(?:don'?t|do\s+not)\b[^.?!]{0,60}\bi(?:'m|\s+am)\s+done|"
              r"i(?:'m|\s+am)\s+done\s+with\s+you|we(?:'re|\s+are)\s+done|i(?:'?ll|\s+will)\s+leave\s+you|never\s+talk\s+to\s+me\s+again|warna\s+main|nahi\s+toh\s+main|aakhri\s+baar|main\s+(?:tumhe|tujhe)\s+chhod\s+(?:dungi|dunga|dungi)|"
              r"hum\s+khatam|ab\s+aur\s+nahi|tumse\s+(?:koi\s+)?(?:rishta|baat)\s+nahi)\b|वरना\s+मैं|आखिरी\s+बार|हम\s+खत्म")

CHECKS: tuple[tuple[str, int, str, str], ...] = (
    ("absolute", 1, _ABSOLUTE, "Words like “always” and “never” can sound like a verdict on who they are. Describing the one time that hurt is easier to hear."),
    ("blame", 2, _BLAME_OPEN, "Starting with blame tends to make people defend themselves. Starting with how you felt is easier to hear."),
    ("contempt", 3, _CONTEMPT, "Name-calling and mockery hurt more than the point you are making. Say what you felt and what you need instead."),
    ("sarcasm", 2, _SARCASM, "Sarcasm can read as mocking, even when it is meant lightly. Saying it plainly is kinder."),
    ("demand", 2, _DEMAND, "A demand can bring a “no”. A request, with room for them to answer, is more likely to get a “yes”."),
    ("ultimatum", 3, _ULTIMATUM, "An ultimatum can make the other person feel cornered, and it is hard to take back. Say what you need and when you can talk."),
)
_COMPILED = tuple((code, weight, re.compile(pattern, re.I | re.M), tip) for code, weight, pattern, tip in CHECKS)
_SHOUT = re.compile(r"[!?]{3,}|\?!|!\?")

TONES = {"gentle": "Gentle", "sharp": "A little sharp", "harsh": "Harsh"}


def _shouting(text: str) -> bool:
    letters = [c for c in text if c.isalpha() and c.isascii()]
    return (len(letters) >= 12 and sum(1 for c in letters if c.isupper()) / len(letters) > 0.6) or bool(_SHOUT.search(text))


def _lang(text: str) -> str:
    return "hinglish" if len(re.findall(r"\b(?:tum|tu|aap|hamesha|nahi|kya|main|mujhe|hai|karo|karte|karti|tumhari|tumne|wajah|galti)\b", text, re.I)) >= 2 or re.search(r"[ऀ-ॿ]", text) else "en"


def check(text: Any) -> dict[str, Any]:
    """``{tone, line, flags, frame, lang}`` for a draft. ``flags`` are ``{code, start, end, text, tip}`` spans into ``text`` exactly as given (at most 12).
    ``line`` says the tone in words and, when one thing stands out, why. No flag at all is "Gentle"."""
    raw = str(text or "")[:1500]
    flags: list[dict[str, Any]] = []
    score = 0
    seen: dict[str, int] = {}
    for code, weight, rx, tip in _COMPILED:
        for m in rx.finditer(raw):
            if not m.group(0).strip():
                continue
            if len(flags) < 12:
                flags.append({"code": code, "start": m.start(), "end": m.end(), "text": raw[m.start():m.end()].strip(), "tip": tip})
            seen[code] = seen.get(code, 0) + 1
            score += weight if seen[code] == 1 else 1
    if _shouting(raw):
        score += 2
        seen["shouting"] = 1
    flags.sort(key=lambda f: f["start"])
    harsh = score >= 3 or "contempt" in seen or "ultimatum" in seen
    tone = "harsh" if harsh else "sharp" if score >= 1 else "gentle"
    line = TONES[tone]
    if tone == "sharp" and flags:
        line = f"A little sharp: \u201c{flags[0]['text']}\u201d may make them defensive"
    elif tone == "harsh" and flags:
        line = "Harsh: this may be hard for them to hear"
    lang = _lang(raw)
    return {"tone": tone, "line": line, "flags": flags, "frame": FRAME[lang], "lang": lang, "shouting": "shouting" in seen}
