"""Quit support in Talk: what Bubbles says on its own, with fixed words and no model, when someone brings up an urge, a slip, or porn (Phase Q).

``detect`` is pure and only looks at a message safety triage rated clear (chat_pipeline.route_turn calls it after every safety route, through
``brain.decide``). ``reply`` returns one of the fixed sentences in ``quit_safety`` with a link to the urge helper or to Quit. Nothing here reads the person's
data, and the message never reaches an outside model. No shame word appears (tests read every sentence this module can say).
"""
from __future__ import annotations

import hashlib
import re
from typing import Any

import quit_safety as Q

INTENTS = ("urge", "slip", "porn", "porn_myth")

_NEG = r"(?:don't|do not|dont|not|no longer|never|nahi|nahin|didn't|do nahi)"
_WANT = (r"(?:want(?:ing)?|need(?:ing)?|crav(?:e|ing|ed)|urge for|dying for|itching for|jonesing for|can'?t stop thinking about|miss(?:ing)?|"
         r"mann kar raha|man kar raha|mann hai|man hai|mann ho raha|man ho raha|tadap)")
_SMOKE = (r"(?:cigarettes?|cigs?|smokes?|a smoke|smoking|bidis?|beedis?|tobacco|gutk[ah]|khaini|paan masala|chewing tobacco|vape|vaping|"
          r"sigarette?|sigret|cigarette)")
_DRINK_STRONG = r"(?:beer|whisk(?:e)?y|rum|vodka|wine|daru|sharab|alcohol|booze|liquor|peg)"
_DRINK_WEAK = r"(?:a drink|drinks?|drinking)"
_INTENSE = r"(?:so (?:bad|badly|much)|really|badly|desperately|terribly|right now|can'?t resist|so much)"

_RX_SMOKE = re.compile(rf"\b{_WANT}\b.{{0,40}}\b{_SMOKE}\b|\b{_SMOKE}\b.{{0,40}}\b{_WANT}\b", re.I)
_RX_DRINK_STRONG = re.compile(rf"\b{_WANT}\b.{{0,40}}\b{_DRINK_STRONG}\b|\b{_DRINK_STRONG}\b.{{0,40}}\b{_WANT}\b", re.I)
_RX_DRINK_WEAK = re.compile(rf"\b(?:crav(?:e|ing|ed)|dying for|urge for)\b.{{0,20}}\b{_DRINK_WEAK}\b|\b{_WANT}\b.{{0,20}}\b{_DRINK_WEAK}\b.{{0,30}}\b{_INTENSE}\b|"
                            rf"\b{_DRINK_WEAK}\b.{{0,30}}\b{_WANT}\b.{{0,20}}\b{_INTENSE}\b", re.I)
# "I have a strong urge to smoke". Only verbs that can mean one thing here: "an urge to drink water" is not about alcohol.
_RX_URGE_SMOKE = re.compile(r"\burges? to (?:smoke|vape)\b|\burges? to (?:chew|take|have) (?:a |some )?" + _SMOKE + r"\b", re.I)
_RX_URGE_DRINK = re.compile(r"\burges? to (?:drink|have) (?:a |some )?" + _DRINK_STRONG + r"\b", re.I)
_RX_NO_URGE = re.compile(rf"\b(?:{_NEG}|no|zero|without|haven'?t|hasn'?t)\b(?: \w+){{0,3}} urges?\b|\burges?\b.{{0,30}}\b(?:is|has|have) (?:gone|passed|stopped)\b", re.I)
_RX_NEG = re.compile(rf"\b{_NEG}\b(?: \w+){{0,3}} {_WANT}\b|\b{_WANT}\b.{{0,25}}\b(?:nahi|nahin|no more|anymore|any more)\b", re.I)
_RX_SLIP = re.compile(r"\b(?:slipped(?: up)?|slip(?:ped)? up|slip-up|relapsed?|fell off the wagon|fell off|broke my (?:streak|quit|promise|resolution|run|fast)|"
                      r"ruined (?:my|the) (?:streak|progress|quit|run|days)|messed up (?:my )?(?:quit|streak)|gave in)\b", re.I)
_RX_SLIP_USE = re.compile(r"\b(?:smoked|had a (?:cigarette|smoke|drink|beer|peg)|drank|chewed|gutk[ah] kha|sigarette? pi|daru pi|peg li)\b.{0,40}\b(?:again|after \w+ days|"
                          r"after quitting|despite|i promised|i was doing so well)\b|\b(?:again|after quitting|after \w+ days)\b.{0,40}\b(?:smoked|had a (?:cigarette|smoke|drink|beer)|drank|chewed)\b", re.I)
_RX_PORN = re.compile(r"\b(?:porn(?:ography)?|nofap|no fap|xxx videos?)\b", re.I)
_RX_PORN_HABIT = re.compile(r"\b(?:stop|quit|cut (?:down|back)|less|too much|addict\w*|can'?t stop|again|urge|crav\w+|hooked|habit|struggl\w+|watched|watching|"
                            r"want to watch|relapse\w*|slipped)\b", re.I)
_RX_PORN_MYTH = re.compile(r"\b(?:testosterone|semen retention|rewir\w+|reboot\w*|brain damage|erectile|ed\b|energy|superpower\w*|dopamine)\b", re.I)
_RX_NOT_ME = re.compile(r"\b(?:my (?:friend|brother|husband|boyfriend|partner|dad|father|son)|he|she|they) (?:is|was|keeps|watches|watched|smokes|smoked|drinks|drank)\b", re.I)


def detect(text: str) -> dict[str, Any] | None:
    """``{"intent", "habit"}`` for a message about an urge, a slip or porn, else None. Pure. Messages about someone else, and negations
    ("I don't want a cigarette"), are not matched."""
    t = " ".join(str(text or "").split())
    if not t or len(t) > 400 or _RX_NOT_ME.search(t):
        return None
    if _RX_PORN.search(t):
        if _RX_PORN_MYTH.search(t):
            return {"intent": "porn_myth", "habit": "porn"}
        return {"intent": "porn", "habit": "porn"} if _RX_PORN_HABIT.search(t) else None
    negated = bool(_RX_NEG.search(t))
    if _RX_SLIP.search(t) or _RX_SLIP_USE.search(t):
        habit = "alcohol" if re.search(rf"\b{_DRINK_STRONG}\b|\bdrank|a drink|drinking\b", t, re.I) and not re.search(_SMOKE, t, re.I) else "tobacco" if re.search(_SMOKE, t, re.I) else None
        return {"intent": "slip", "habit": habit}
    if negated or _RX_NO_URGE.search(t):
        return None
    if _RX_SMOKE.search(t) or _RX_URGE_SMOKE.search(t):
        return {"intent": "urge", "habit": "tobacco"}
    if _RX_DRINK_STRONG.search(t) or _RX_DRINK_WEAK.search(t) or _RX_URGE_DRINK.search(t):
        return {"intent": "urge", "habit": "alcohol"}
    return None


_URGE_LINK = "[Open the urge helper](/quit?urge={habit})"
_SLIP_LINK = "[Open Quit](/quit?slip={habit})"
_HI_URGE = "Mann kar raha hai, samajh sakta hoon. "
_HI_SLIP = "Ek baar ho gaya, ye sab kuch khatam nahi karta. "


def _pick(seed: str, options: list[str]) -> str:
    return options[int(hashlib.sha256(seed.encode("utf-8")).hexdigest(), 16) % len(options)]


def reply(intent: str, habit: str | None, *, seed: str = "", language: str = "en") -> str:
    """The fixed words for a detected intent. ``habit`` is None for a slip that did not say what (the link then opens Quit without a habit)."""
    h = habit or "tobacco"
    if intent == "urge":
        lead = _HI_URGE if language == "hi-latn" else ""
        extra = _pick(seed, [Q.URGE_WAIT, "You have made it through urges before."])
        return f"{lead}{Q.URGE_REPLY} {extra}\n\n{_URGE_LINK.format(habit=h)}"
    if intent == "slip":
        lead = _HI_SLIP if language == "hi-latn" else ""
        return f"{lead}{Q.SLIP_REPLY}\n\n{_SLIP_LINK.format(habit=h)}"
    if intent == "porn_myth":
        return f"{Q.PORN_MYTHS} {Q.COUNSELLOR}"
    return f"{Q.PORN_REPLY}\n\n[Open Quit](/quit)"


def every_sentence() -> list[str]:
    """Everything this module can say (for the no-shame-word test)."""
    out = [Q.URGE_REPLY, Q.URGE_WAIT, Q.SLIP_REPLY, Q.PORN_REPLY, Q.PORN_MYTHS, Q.COUNSELLOR, _HI_URGE, _HI_SLIP]
    for intent in INTENTS:
        for habit in (None, *Q.HABITS):
            for lang in ("en", "hi-latn"):
                out.append(reply(intent, habit, seed="x", language=lang))
    return out
