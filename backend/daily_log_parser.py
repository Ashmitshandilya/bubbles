"""Deterministic parser for rich, natural-language daily health logs.

Users should be able to write "I slept 6h 42m, oats and banana for breakfast,
walked 6,420 steps, period day 3, cramps 4/10 ..." without a form. This module
pulls out the *explicitly stated* measurements only. Nothing is inferred or
filled in: a log with no sleep mention produces no sleep metric, a log that says
"no medication" produces an explicit empty medication list, and reference
nutrition estimates are labelled as estimates and only attached to foods that
exist in Bubbles' food reference.

Symptoms, denials and temporal status come from ``health_semantics`` (passed in
as ``facts``); this module owns the numeric/lexical metrics around them.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable

from event_dates import LAST_NIGHT, day_phrase, find_dates, stated_date, user_today, vague_day
from health_semantics import MEDICATION_NAME_PATTERN, Fact, analyze, display_name, normalize, split_sentences

_NUM = r"(\d+(?:[.,]\d+)?)"
_I = re.I
# Units are written longest-first with a word boundary: "6 hours 42 minutes" must never be read as "6 h" + "ours".
_HR_U = r"(?:hours?|hrs?|h)\b"
_MIN_U = r"(?:minutes?|mins?|m)\b"


def _num(text: str) -> float:
    t = text.strip()
    if re.fullmatch(r"\d{1,3}(?:,\d{3})+", t):
        return float(t.replace(",", ""))
    return float(t.replace(",", "."))


# --------------------------------------------------------------------------
# Sleep
# --------------------------------------------------------------------------
_SLEEP_HM = re.compile(
    r"(?:slept|sleep(?:ing)?|asleep|sleep (?:duration|time|total))\D{0,25}?(\d{1,2})\s*" + _HR_U + r"\s*(?:and\s*)?(?:(\d{1,2})\s*" + _MIN_U + r")?", _I)
_SLEEP_HM_REV = re.compile(r"(\d{1,2})\s*" + _HR_U + r"\s*(?:and\s*)?(?:(\d{1,2})\s*" + _MIN_U + r")?\s*(?:of\s+)?sleep\b", _I)
_SLEEP_HINGLISH = re.compile(r"(\d{1,2}(?:\.\d)?)\s*(?:ghante|ghanta|ghanton)\s*(?:tak\s+)?(?:soya|soyi|so\s+paya|so\s+payi|neend\s+li)\b", re.I)
_SLEEP_DEC = re.compile(r"(?:slept|sleep(?:ing)?)\D{0,15}?" + _NUM + r"\s*" + _HR_U + r"|" + _NUM + r"\s*" + _HR_U + r"\s*(?:of\s+)?sleep\b", _I)
_TIME = r"(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?"
_BEDTIME = re.compile(r"(?:went to (?:bed|sleep)|bed ?time|in bed|bed at|bed|fell asleep|lights out|slept at|asleep at)\s*(?:at|around|by|~|:)?\s*" + _TIME, _I)
_WAKE = re.compile(
    r"(?:woke(?: up)?|wake(?:[- ]?up)?(?: time)?|got up|waking up|up)\s*(?:at|around|by|~|:)\s*" + _TIME
    + r"|(?:woke(?: up)?|wake(?:[- ]?up)?|got up)\s+(\d{1,2}:\d{2})\s*(am|pm)?"
    + r"|\bup\s+(\d{1,2}:\d{2})\s*(am|pm)?", _I)
# "Slept from 22:50 to 06:30" / "slept 10pm-6am": both ends must be clock times (a colon or am/pm), never bare numbers
_SLEEP_RANGE = re.compile(r"(?:slept|sleep|asleep|in bed)\s*(?:from|between)?\s*" + _TIME + r"\s*(?:to|until|till|-|–|—|and)\s*" + _TIME, _I)
# "woke up twice" / "woke up 3 times", with no "during the night"; "woke up at 6" is a wake time, not a count
_AWAKE_PLAIN = re.compile(r"\bwoke(?:\s+up)?\s+(?:(\d+)\s+times|(once|twice)|(three|four|five)\s+times|(a few|several)\s+times)\b", re.I)
_SKIPPED_MEAL = re.compile(r"\b(?:skipped|missed|(?:didn'?t|did\s+not)\s+(?:eat|have)|had\s+no|no)\s+(?:my\s+|the\s+|any\s+)?(breakfast|lunch|dinner)\b", re.I)
_AWAKE = re.compile(r"woke up\s+(?:(\d+)|(once|twice)|(three|four|five) times|(a few|several) times)(?:\s+times)?\s*(?:during|in|at)\s+(?:the\s+)?night", _I)
_SLEEP_Q_NUM = re.compile(r"sleep quality\D{0,8}(\d{1,2})\s*/\s*10", _I)
_SLEEP_Q_WORD = re.compile(r"slept\s+(?:very\s+|pretty\s+|quite\s+|fairly\s+)?(great|well|badly|poorly|terribly|okay|ok|fine|deeply|restlessly)", _I)
_SLEEP_Q_MAP = {"great": 9, "deeply": 9, "well": 8, "fine": 6, "okay": 6, "ok": 6, "badly": 3, "poorly": 3, "restlessly": 3, "terribly": 2}

# --------------------------------------------------------------------------
# Cycle
# --------------------------------------------------------------------------
_CYCLE_DAY = re.compile(r"(?:cycle day|period day|\bcd)\s*(\d{1,2})\b|day\s+(\d{1,2})\s+of\s+(?:my\s+)?(?:cycle|period)", _I)
_FLOW = re.compile(r"\b(very heavy|heavy|moderate|medium|light|spotting)\s+(?:flow|bleeding|period)\b|\bflow\W{0,4}(?:is |was |:)?\s*(very heavy|heavy|moderate|medium|light|spotting)\b", _I)
_PERIOD_START = re.compile(r"\b(?:period (?:started|began|came|is here|is on|has started)|started (?:my )?period|on my period|having my period|menstruating)\b", _I)
# The day bleeding began (not just "on my period"): only this is a period start the Cycle page can use.
_PERIOD_BEGAN = re.compile(r"\b(?:periods? (?:has )?(?:started|began|came)|started (?:my )?period|got my period)\b", _I)
_NO_CLEAR_DAY = re.compile(r"\blast (?:week|month)\b|\b(?:a few|some|couple of) (?:days|weeks)\b|\brecently\b", _I)
_PERIOD_END = re.compile(r"\b(?:period (?:ended|stopped|finished|is over|has ended)|(?:ended|finished) (?:my )?period)\b", _I)
# The end as the person's own news, at the start of a clause: not a wish, not "when my period ended", not someone else's period.
_PERIOD_ENDED = re.compile(r"(?:^|[.!?;,\n]|\b(?:and|but)\b)\s*(?:(?:so|today|yesterday|finally|yay)\b[ ,]*)*(?:my )?period (?:has )?(?:finally |just )?(?:ended|stopped|finished|got over|is over)\b", _I)
_LONG_AGO = re.compile(r"\b(?:weeks?|months?|years?) ago\b", _I)
# an explicit "not active" beats anything inferred from a cycle day ("Cycle day 14, period not active")
_PERIOD_INACTIVE = re.compile(
    r"\bperiod\s+(?:is\s+)?(?:not|isn't)\s+(?:active|on|here|happening|started)\b|\bperiod\s+(?:is\s+)?inactive\b|"
    r"\bnot\s+(?:on|having)\s+(?:my\s+)?period\b|\bno period\s+(?:today|now)\b", _I)

# --------------------------------------------------------------------------
# Hydration / caffeine / activity / body / vitals
# --------------------------------------------------------------------------
_VOL = r"(l|lit(?:er|re)s?|ml|glass(?:es)?|cups?|bottles?)"
_WATER_A = re.compile(_NUM + r"\s*" + _VOL + r"\s*(?:of\s+)?water", _I)
_WATER_B = re.compile(r"water\D{0,12}?" + _NUM + r"\s*" + _VOL + r"\b", _I)
# "drank 2 glasses", "had 3 glasses": glasses with no drink named are water. Never when another drink is named right after.
_WATER_D = re.compile(r"\b(?:drank|drunk|had|have\s+had)\s+(?:about\s+|around\s+|like\s+)?" + _NUM + r"\s*(glass(?:es)?|bottles?)\b"
                      r"(?!\s*(?:of\s+)?(?:juice|milk|wine|beer|soda|coke|chai|tea|coffee|lassi|buttermilk|chaas|shake|smoothie|alcohol|whisky|rum|vodka|cola))", _I)
_WATER_C = re.compile(r"(?:drank|drink|drinking|had)\D{0,15}?" + _NUM + r"\s*(l|lit(?:er|re)s?|ml)\b", _I)
_NAP = re.compile(r"\bnap(?:ped|ping)?\s+(?:for\s+)?(\d{1,3})\s*(min(?:ute)?s?|hours?|hrs?|h)\b|\b(\d{1,3})\s*[- ]?(min(?:ute)?s?|hours?|hrs?|h)\s+nap\b", _I)
_CAFFEINE = re.compile(r"\b(\d+|a|one|two|three|four|five)\s*(?:cups?|mugs?|glasses?)\s*(?:of\s+)?(coffee|tea|chai|espresso|latte|cappuccino)\b", _I)
# "Coffee: 1 cup", "Tea - 2 cups"
_CAFFEINE_B = re.compile(r"\b(coffee|tea|chai|espresso|latte|cappuccino)\s*[:\-–]\s*(\d+|a|one|two|three|four|five)\s*(?:cups?|mugs?|glasses?)\b", _I)
_STEPS = re.compile(r"\b([\d,]{3,7})\s*steps\b|\bsteps\W{0,6}([\d,]{3,7})\b", _I)
_EXERCISE_WORDS = (r"yoga|walk(?:ed|ing)?|run(?:ning)?|ran|jog(?:ged|ging)?|gym|workout|worked\s+out|cycl(?:ing|ed)|swim(?:ming)?|swam|exercise[sd]?|pilates|stretch(?:ing|ed)|"
                   r"danc(?:ing|ed)|hik(?:ing|ed)|strength|cardio|zumba")
_EX_A = re.compile(r"\b(\d{1,3})\s*(?:minutes?|mins?)\s*(?:of\s+)?(" + _EXERCISE_WORDS + r")\b", _I)
_EX_B = re.compile(r"\b(" + _EXERCISE_WORDS + r")\s*(?:for|:)?\s*(\d{1,3})\s*(?:minutes?|mins?)\b", _I)
_EX_H = re.compile(r"\b(\d(?:\.\d)?)\s*" + _HR_U + r"\s*(?:of\s+)?(" + _EXERCISE_WORDS + r")\b", _I)
# "Gym for 1 hour 15 minutes" / "1 hour 15 minutes of yoga": hours plus optional minutes
_EX_HM_B = re.compile(r"\b(" + _EXERCISE_WORDS + r")\s*(?:for|:)?\s*(\d(?:\.\d)?)\s*" + _HR_U + r"(?:\s*(?:and\s*)?(\d{1,2})\s*" + _MIN_U + r")?", _I)
_EX_HM_A = re.compile(r"\b(\d(?:\.\d)?)\s*" + _HR_U + r"\s*(?:and\s*)?(\d{1,2})\s*" + _MIN_U + r"\s*(?:of\s+)?(" + _EXERCISE_WORDS + r")\b", _I)
# "ran 5 km", "walked 3.5 kilometres": a distance with no minutes; the time is estimated from an easy pace and flagged as an estimate
_EX_KM = re.compile(r"\b(run|ran|running|jog(?:ged|ging)?|walk(?:ed|ing)?|cycl(?:ed|ing)|swam|swim(?:ming)?|hik(?:ed|ing))\b\D{0,20}?(\d{1,3}(?:\.\d+)?)\s*(?:km|kms|kilomet(?:er|re)s?)\b", _I)
_MIN_PER_KM = {"r": 6, "j": 7, "w": 12, "c": 4, "s": 25, "h": 15}
_WEIGHT = re.compile(r"(?:weight|weigh(?:ed|s)?)\D{0,24}?(\d{2,3}(?:\.\d+)?)\s*(kg|kgs|lbs?|pounds)\b", _I)
# a number that is a wish or somebody's advice, not a reading: "should be 55 kg someday", "my goal is 60 kg", "want to reach 58 kg"
_WEIGHT_WISH = re.compile(r"\b(?:should|ought\s+to|want\s+to|wanna|goal|target|aim(?:ing)?|ideal|someday|one\s+day|hope|wish|trying\s+to\s+(?:reach|get\s+to))\b", _I)
_HR = re.compile(r"(?:resting\s+)?(?:\bhr\b|heart rate|pulse)\D{0,8}?(\d{2,3})(?:\s*bpm)?", _I)
_BP = re.compile(r"(?:\bbp\b|blood pressure)\D{0,8}?(\d{2,3})\s*/\s*(\d{2,3})", _I)
_TEMP = re.compile(r"\b(?:temp(?:erature)?\D{0,8}?|fever\D{0,12}?)(\d{2,3}(?:\.\d+)?)\s*°?\s*([cf])?\b", _I)
_SPO2 = re.compile(r"(?:spo2|oxygen(?: saturation)?)\D{0,8}?(\d{2,3})\s*%?", _I)

# --------------------------------------------------------------------------
# Mood / energy / stress / nutrition
# --------------------------------------------------------------------------
_MOOD_WORD = r"(stable|calm|happy|good|great|low|sad|irritable|anxious|moody|okay|ok|fine|neutral|flat|content|positive|stressed|up and down|tearful)"
_MOOD_A = re.compile(r"\bmood\s*(?:was|is|:|felt|seems?)?\s*(?:a bit |a little |fairly |pretty |quite |very |mostly |generally |relatively )?" + _MOOD_WORD + r"\b", _I)
_MOOD_B = re.compile(r"\b(?:feeling|felt|feel)\s+(?:a bit |a little |fairly |quite |very |mostly |relatively )?(calm|happy|good|great|sad|irritable|anxious|stable|content|low|moody|stressed|okay|fine)\b", _I)
_MOOD_NUM = re.compile(r"\bmood(?:\s+(?:is|was))?\W{0,6}(\d{1,2})\s*/\s*10", _I)
_FEELING_NUM = re.compile(r"\b(?:feeling|felt|feel)\W{0,6}(\d{1,2})\s*/\s*(10|5)\b", _I)
_MOOD_FIVE = re.compile(r"\bmood(?:\s+(?:is|was))?\W{0,6}([0-5])\s*(?:/|out\s+of)\s*5\b", _I)
# "mood acha hai", "mood kharab hai": the Hinglish words people use, mapped to the same mood words
_MOOD_HI = re.compile(r"\bmood\s+(?:bahut\s+|thoda\s+|ekdum\s+)?(acha|accha|achha|badhiya|mast|theek|thik|kharab|bura|off|down|low)\b", _I)
_MOOD_HI_MAP = {"acha": "good", "accha": "good", "achha": "good", "badhiya": "great", "mast": "great", "theek": "okay", "thik": "okay",
                "kharab": "low", "bura": "low", "off": "low", "down": "low", "low": "low"}
_ENERGY_A = re.compile(r"\benergy\s*(?:level)?\s*(?:was|is|:|felt)?\s*(?:a bit |a little |somewhat |quite |very |slightly )?(low|lower|high|higher|moderate|good|ok|okay|fine|normal|drained|great)\b", _I)
_ENERGY_B = re.compile(r"\b(low|lower|high|good|reduced)\s+energy\b", _I)
_ENERGY_NUM = re.compile(r"\benergy\W{0,6}(\d{1,2})\s*/\s*10", _I)
_STRESS_NUM = re.compile(r"\bstress(?:ed)?(?:\s*level)?(?:\s+(?:is|was))?\W{0,10}(\d{1,2})\s*/\s*10", _I)
_STRESS_WORD = re.compile(r"\bstress(?:\s*level)?\s*(?:was|is|:)?\s*(low|moderate|medium|high|mild)\b", _I)
_ANXIETY_NUM = re.compile(r"\banxiety(?:\s+(?:is|was))?\W{0,6}(\d{1,2})\s*/\s*10", _I)
_FOCUS = re.compile(r"\bfocus\s*(?:was|is|:)?\s*(good|poor|low|fine|sharp|scattered)\b", _I)
_CALORIES = re.compile(r"\b(\d{3,4})\s*(?:kcal|cal|calories)\b", _I)
_PROTEIN = re.compile(r"\b(\d{1,3})\s*g\s*(?:of\s+)?protein\b|\bprotein\W{0,6}(\d{1,3})\s*g\b", _I)

_SLOT = r"(breakfast|lunch|dinner|brunch|snacks?)"
_SLOT_FOR = re.compile(r"\b(?:for|at)\s+(?:my\s+)?" + _SLOT + r"\b", _I)
_SLOT_HEAD = re.compile(r"\b" + _SLOT + r"\s*(?::|-|–|was|were|had|included)\s*", _I)
_MEALS_HEAD = re.compile(r"\bmeals\s*:\s*", _I)          # "Meals: poha, curd, roti and sabzi" (no slot named)
# "had lunch", "ate breakfast", "lunch done": a meal eaten with no food named
_ATE_SLOT = re.compile(r"\b(?:had|ate|eaten|finished|done\s+with|kha\s+liya|khaya|khaa\s+liya)\s+(?:my\s+|the\s+)?(breakfast|brunch|lunch|dinner)\b(?!\s+(?:with|at|of)\b)|"
                       r"\b(breakfast|brunch|lunch|dinner)\s+(?:done|ho\s+gaya|kar\s+liya|kha\s+liya)\b", _I)
_SLOT_WITH = re.compile(r"\b(?:had|ate|eaten)\s+(?:my\s+|the\s+)?(breakfast|brunch|lunch|dinner)\s+(?:with|of)\s+([^.;!?\n]{2,80})", _I)
_SLOT_KW = re.compile(r"\b(?:breakfast|brunch|lunch|dinner|snacks?)\b", _I)
_SLOT_ORDER = ("breakfast", "brunch", "lunch", "snack", "dinner", "meals")
_EAT_VERB = re.compile(r"\b(?:had|ate|eaten|have|having|eating|eat)\s+", _I)
_FOOD_SPLIT = re.compile(r",|\band\b|&|\bwith\b|\+|\bplus\b|\bthen\b", _I)
_FOOD_DET = re.compile(r"^(?:a|an|the|some|my|one|two|three|\d+(?:/\d+)?|(?:a )?(?:bowl|plate|cup|glass|piece|slice|serving|portion|handful) of|few|little)\s+", _I)
_FOOD_STOP = {"nothing", "something", "skipped", "also", "then", "it", "that", "this", "food", "meal", "snack", "lunch", "dinner", "breakfast", "i", "we"}
_SUPPLEMENTS = {"iron", "magnesium", "calcium", "zinc", "folic acid", "folate", "multivitamin", "multivitamins", "probiotic", "probiotics", "melatonin",
                "ashwagandha", "omega-3", "omega 3", "omega3"}

# Number words in front of a unit ("twenty minutes", "two glasses", "do glass paani", "saat ghante") become digits; nothing else is touched.
_NUMBER_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
                 "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "forty five": 45, "forty-five": 45, "fifty": 50, "sixty": 60, "ninety": 90,
                 "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6, "che": 6, "saat": 7, "aath": 8, "nau": 9, "das": 10}
_UNIT_AHEAD = r"(?=\s*(?:hours?|hrs?|ghante|ghanta|ghanton|minutes?|mins?|glass(?:es)?|gilaas|glasses|cups?|bottles?|lit(?:er|re)s?|l\b|ml\b|km\b|kms\b))"
_NUMBER_WORD_RX = re.compile(r"\b(" + "|".join(sorted(map(re.escape, _NUMBER_WORDS), key=len, reverse=True)) + r")\b" + _UNIT_AHEAD, re.I)
_A_VESSEL_RX = re.compile(r"\b(?:a|an)\s+(?=(?:big\s+|small\s+|large\s+)?(?:glass|cup|bottle|mug)\s+of\s+(?:water|paani|pani)\b)", re.I)
_HALF_RX = re.compile(r"\b(?:half|aadha|adha)\s+(?:a\s+)?(lit(?:er|re)|l)\b", re.I)
# Hinglish logging words: "paani piya" is "drank water", "glass" spellings, "gilaas".
_HINGLISH_LOG = ((re.compile(r"\b(?:paani|pani|paanee)\b", re.I), "water"), (re.compile(r"\bgilaas\b", re.I), "glasses"),
                 (re.compile(r"\b(?:piya|piyaa|pi\s+liya|pee\s+liya|piye|pia)\b", re.I), "drank"))


def _canon(text: str) -> str:
    """The message with number words before units as digits and the common Hinglish logging words in English, so one set of rules reads both."""
    t = _HALF_RX.sub(lambda m: "0.5 " + m.group(1), text)
    t = _A_VESSEL_RX.sub("1 ", t)   # "drank a bottle of water" is one bottle
    t = _NUMBER_WORD_RX.sub(lambda m: str(_NUMBER_WORDS[m.group(1).lower()]), t)
    for rx, word in _HINGLISH_LOG:
        t = rx.sub(word, t)
    return t


# A clause that only plans, wishes or supposes logs nothing: "if I don't do 10000 steps...", "will sleep 8 hours tonight", "want to drink 3 litres".
_CLAUSE = re.compile(r"[^.,;!?\n]+|[.,;!?\n]+")
_CLAUSE_JOIN = re.compile(r"\s+\b(?:and|but|so|then|aur|lekin|par|phir)\b\s+", re.I)
_UNREAL = re.compile(
    r"^\W*(?:(?:and|but|so|then|also|ok|okay|hey|bubbles)\b[\s,]*)*(?:if|unless|suppose|supposing|imagine|in case|what if|even if|whether)\b|"
    r"\b(?:will|won'?t|i'?ll|shall|going to|gonna|plan(?:ning)? to|want(?:s)? to|wanna|hope to|hoping to|try(?:ing)? to|need to|have to|should|must|ought to|"
    r"aim(?:ing)? to|goal|target|tonight|tomorrow|next (?:week|time)|later today|someday|"
    r"\w+(?:unga|ungi|oonga|oongi))\b", re.I)


def _drop_unreal(text: str) -> str:
    """The message without the clauses that plan, wish or suppose, so a goal or a "what if" is never saved as done. Unchanged when there are none."""
    out: list[str] = []
    for piece in _CLAUSE.findall(text):
        if not piece.strip() or not re.search(r"\w", piece):
            out.append(piece)
            continue
        parts = _CLAUSE_JOIN.split(piece)
        kept = [p for p in parts if not _UNREAL.search(p)]
        out.append(" and ".join(kept) if len(kept) != len(parts) else piece)
    return "".join(out)


_COUNT_WORDS = {"a": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "once": 1, "twice": 2, "a few": 3, "several": 4}


# --------------------------------------------------------------------------
@dataclass
class DailyLog:
    log_date: str
    metrics: dict[str, Any] = field(default_factory=dict)
    meals: dict[str, list[str]] = field(default_factory=dict)
    meal_phrases: dict[str, list[str]] = field(default_factory=dict)   # the words the user used per slot (quantities kept)
    estimates: dict[str, Any] = field(default_factory=dict)
    domains: set[str] = field(default_factory=set)
    # A value told about another day than log_date, by its event metric ("sleep", "water", "meal-lunch"): "yesterday I slept 6h, today 2 L
    # of water" keeps each on its own day. A metric that is not here is on log_date.
    days: dict[str, str] = field(default_factory=dict)
    # The message says it happened on an earlier day without saying which ("a few days ago"): nothing is saved, Bubbles asks which day.
    unsure_day: bool = False
    today: str = ""   # the person's day when the message was read, so a reply names other days against the same today

    def day_of(self, metric: str) -> str:
        return self.days.get(metric, self.log_date)

    @property
    def is_daily_log(self) -> bool:
        return len(self.domains) >= 3

    def to_dict(self) -> dict[str, Any]:
        return {"log_date": self.log_date, "metrics": self.metrics, "meals": self.meals,
                "estimates": self.estimates, "domains": sorted(self.domains)}


def _clock(h: str, m: str | None, ap: str | None, role: str) -> str | None:
    hour, minute = int(h), int(m) if m else 0
    if minute > 59 or hour > 24:
        return None
    ap = (ap or "").lower().replace(".", "")
    if ap == "pm" and hour < 12:
        hour += 12
    elif ap == "am" and hour == 12:
        hour = 0
    elif not ap and not m:
        return None
    elif not ap:
        if role == "bed" and 7 <= hour <= 11:
            hour += 12
        elif role == "bed" and hour == 12:
            hour = 0
    if hour >= 24:
        return None
    return f"{hour:02d}:{minute:02d}"


#: a day word is never a food ("lunch was dal chawal and today breakfast was poha")
_DAY_WORDS = frozenset({"today", "yesterday", "tonight", "tomorrow", "last night", "this morning", "aaj", "kal", "kal raat"})


def _foods(phrase: str) -> list[str]:
    out: list[str] = []
    for part in _FOOD_SPLIT.split(phrase):
        item = part.strip(" .,:;-–")
        for _ in range(2):
            item = _FOOD_DET.sub("", item).strip()
        item = re.sub(r"\b(?:for|at)\b.*$", "", item).strip().lower()
        if not item or item in _FOOD_STOP or item in _DAY_WORDS or len(item.split()) > 3 or not re.search(r"[a-z]", item) or re.search(r"\d", item):
            continue
        out.append(item)
    return list(dict.fromkeys(out))


def _meals(text: str, raw: dict[str, list[str]] | None = None) -> dict[str, list[str]]:
    slots: dict[str, list[str]] = {}
    raw = raw if raw is not None else {}
    prev_end = 0
    for m in _SLOT_FOR.finditer(text):
        sentence_start = max(text.rfind(".", 0, m.start()), text.rfind("\n", 0, m.start()), text.rfind("!", 0, m.start())) + 1
        start = max(prev_end, sentence_start)
        phrase = text[start:m.start()]
        verbs = list(_EAT_VERB.finditer(phrase))
        if verbs:
            phrase = phrase[verbs[-1].end():]
        elif start == prev_end and prev_end > sentence_start:
            phrase = phrase.lstrip(" ,;")
        else:
            comma = phrase.rfind(",")
            phrase = phrase[comma + 1:] if comma != -1 else phrase
            phrase = re.sub(r"^\s*(?:i|we)\s+", "", phrase, flags=_I)
        foods = _foods(phrase)
        slot = m.group(1).lower().rstrip("s") if m.group(1).lower().startswith("snack") else m.group(1).lower()
        if foods:
            raw.setdefault(slot, []).append(phrase.strip(" .,:;-"))
            slots.setdefault(slot, [])
            slots[slot] += [f for f in foods if f not in slots[slot]]
        prev_end = m.end()
    # "Breakfast was oats and a banana, lunch was rice and dal": each slot owns only the words up to the NEXT slot word
    heads = [(m.start(), m.end(), m.group(1).lower()) for m in _SLOT_HEAD.finditer(text)]
    heads += [(m.start(), m.end(), "meals") for m in _MEALS_HEAD.finditer(text)]
    heads.sort()
    for k, (_a, b, slot) in enumerate(heads):
        phrase = text[b:b + 160]
        kw = _SLOT_KW.search(phrase)
        if kw:
            phrase = phrase[:kw.start()]
        if k + 1 < len(heads):
            phrase = phrase[:max(0, heads[k + 1][0] - b)]
        phrase = re.split(r"[.;\n!?]", phrase, maxsplit=1)[0]
        slot = "snack" if slot.startswith("snack") else slot
        foods = _foods(phrase)
        if foods:
            raw.setdefault(slot, []).append(phrase.strip(" .,:;-"))
            slots.setdefault(slot, [])
            slots[slot] += [f for f in foods if f not in slots[slot]]
    for m in _SLOT_WITH.finditer(text):   # "had lunch with rice and dal", "ate dinner of roti and sabzi"
        slot, phrase = m.group(1).lower(), m.group(2)
        foods = _foods(phrase)
        if foods and slot not in slots:
            raw.setdefault(slot, []).append(phrase.strip(" .,:;-"))
            slots[slot] = foods
    order = {name: i for i, name in enumerate(_SLOT_ORDER)}
    return dict(sorted(slots.items(), key=lambda kv: order.get(kv[0], len(order))))


def _first(rx: re.Pattern[str], text: str) -> re.Match[str] | None:
    return rx.search(text)


_MED_NAME = "(?:" + MEDICATION_NAME_PATTERN.replace(" ", r"[\s\-]+") + ")"
_MED_VERB = re.compile(r"\b(?:took|taking|take|taken|popped|swallowed|had|started|using|on)\s+", _I)
_MED_ITEM = re.compile(
    r"(?:(?:my|some|a|an|the|one|two|\d+)\s+)?(?:\d+(?:\.\d+)?\s?(?:mg|mcg|g|iu|ml)\s+)?(" + _MED_NAME + r")\b"
    r"(?:\s+(?:supplements?|tablets?|pills?|capsules?))?(?:\s+\d+(?:\.\d+)?\s?(?:mg|mcg|g|iu|ml))?", _I)
_MED_GENERIC = re.compile(r"\b(?:took|taken|had|have\s+taken)\s+(?:my|the|today'?s|morning|evening|night)\s+((?:[a-z]+\s+){0,2}?)"
                          r"(tablets?|pills?|medicines?|meds|medication|capsules?|inhaler|injection|insulin|dose)\b", _I)
_MED_SEP = re.compile(r"\s*(?:,|&|\+|\band\b|\bplus\b)\s*(?:and\s+)?", _I)


def _med_chain(sentence: str) -> list[str]:
    """Names in 'took A, B and my C' chains. Only names from the shared list are ever returned."""
    out: list[str] = []
    for verb in list(_MED_VERB.finditer(sentence))[:6]:
        pos = verb.end()
        for _ in range(8):
            item = _MED_ITEM.match(sentence, pos)
            if not item:
                break
            out.append(item.group(1))
            pos = item.end()
            sep = _MED_SEP.match(sentence, pos)
            if not sep:
                break
            pos = sep.end()
    return out


def _file_med(name: str, meds: list[str], supps: list[str]) -> None:
    clean = re.sub(r"[\s\-]+", " ", name.strip().lower())
    clean = "omega-3" if clean in {"omega 3", "omega3"} else clean
    if clean in _SUPPLEMENTS or clean.startswith("vitamin") or clean.endswith(("vitamin", "vitamins")):
        supps.append(clean)
    else:
        meds.append(clean)


# A question tells us nothing: "should I walk 10000 steps?" or "is 2 litres of water enough?" must never be saved as a log.
# The opening of a question, with or without its "?": a question word with its helper, or a helper put before its subject.
_ASKS = re.compile(
    r"^(?:(?:hey|hi|hello|ok|okay|so|and|but|also|um|bubbles|please|pls)\b[\s,]*)*"
    r"(?:(?:how (?:much|many|long|often|far|do|does|can|could|should|is|are|was|were|about)|(?:what|when|why|which|where|who) (?:is|are|am|was|were|do|does|did|can|could|should|would|will|have|has))\b"
    r"|(?:am|is|are|was|were|do|does|did|can|could|should|shall|would|will|have|has|may|must) (?:i|we|you|it|my|this|that|there|the|a|an|\d)(?<!\bdid \d)(?<!\bdo \d)\b)", _I)
_ASKS_WITH_MARK = re.compile(r"^(?:(?:hey|hi|ok|okay|so|and|but|also|bubbles)\b[\s,]*)*(?:kya|kitna|kitni|kab|kyun|kyu|any|how|what|when|why|which|where|who|am|is|are|do|does|can|could|should|would|will)\b", _I)
# "can you log 2 glasses of water?" asks Bubbles to save, so it is kept.
_ASKS_TO_SAVE = re.compile(r"\b(?:can|could|will|would) (?:you|u|i) (?:please |pls )?(?:log|add|record|note|save|track|mark)\b|\bplease (?:log|add|record|note|save|track|mark)\b", _I)
# A past fact inside a question is still a fact: "is it ok that I slept only 4 hours?" ("did I ...", "if I ..." and "have I ..." are not).
_TOLD_INSIDE = re.compile(r"(?<!\bif )(?<!\bhave )(?<!\bhad )\b(?:i|i have|i've) (?:(?:only|just|also|already) )?(?:slept|drank|drunk|walked|ran|weighed|did|had|took)\b.*", _I | re.S)
_SENTENCE = re.compile(r"(?:[^.?!\n]|\.(?=\d))+[.?!]*")
_PART = re.compile(r"(?:[^,;]|(?<=\d),(?=\d))+")


def _told(text: str) -> str:
    """The message without the parts that only ask: what is left is what the person told Bubbles. Unchanged when nothing is asked."""
    out: list[str] = []
    done = 0
    for sentence in _SENTENCE.finditer(text):
        words = sentence.group()
        if _ASKS_TO_SAVE.search(words):
            continue
        marked = words.rstrip().endswith("?")
        for part in _PART.finditer(words):
            opening = part.group().strip()
            if _ASKS.match(opening) or (marked and _ASKS_WITH_MARK.match(opening)):   # everything from here on belongs to the question
                inside = _TOLD_INSIDE.search(words[part.start():])
                out += [text[done:sentence.start() + part.start()], inside.group(0).rstrip("?") if inside else ""]
                done = sentence.end()
                break
    return "".join(out) + text[done:]


def only_asks(text: str) -> bool:
    """True when the message is nothing but questions, plans or what-ifs."""
    return not _drop_unreal(_told(_canon(normalize(text)))).strip(" \n,;.?!")


#: metric keys of DailyLog.metrics -> the event metric names build_rule_events uses (DailyLog.days is keyed by those)
_METRIC_EVENT = {"sleep_minutes": "sleep", "water_ml": "water", "caffeine_cups": "caffeine", "nap_minutes": "nap", "steps": "steps",
                 "exercise_minutes": "exercise", "weight_kg": "weight", "heart_rate_bpm": "hr", "systolic_bp": "sys", "diastolic_bp": "dia",
                 "temperature_c": "temp", "spo2_percent": "spo2", "mood": "mood", "mood_score": "mood", "energy": "energy", "energy_score": "energy",
                 "stress": "stress", "stress_score": "stress"}
_DAY_CLAUSE = re.compile(r"(?<=[.;!?])\s+|,\s*(?:and\s+|but\s+|then\s+)?|\s+(?:and|but|then|aur)\s+(?=(?:on\s+|last\s+|this\s+|today|yesterday|aaj|kal\s+raat|"
                     r"\d{1,2}\s+(?:days?|din)|(?:mon|tues|wednes|thurs|fri|satur|sun)day))", _I)


def _event_metrics(log: DailyLog) -> set[str]:
    names = {_METRIC_EVENT[k] for k in log.metrics if k in _METRIC_EVENT}
    names |= {f"meal-{slot}" for slot in log.meals} | {f"meal-{slot}" for slot in log.metrics.get("meals_eaten") or []}
    names |= {f"skipped-{slot}" for slot in log.metrics.get("skipped_meals") or []}
    return names


def _clause_days(text: str, today: date, default: date) -> dict[str, str]:
    """For a message that names two or more days: each value's own day, from the clause it is told in ("yesterday I slept 6 hours, today
    I drank 2 L"). A clause with no day takes the day of the clause before it."""
    days: dict[str, str] = {}
    current = default
    for clause in (c for c in _DAY_CLAUSE.split(text) if c and c.strip()):
        current = stated_date(clause, today) or current
        part = parse_daily_log(clause, now=None, _today=today, _day=current, _whole=False)
        for metric in _event_metrics(part):
            if days.get(metric, part.day_of(metric)) != part.day_of(metric):
                days[metric] = ""   # one kind of value on two days ("walked on Monday and ran on Tuesday") is added up as one: ask instead
            else:
                days.setdefault(metric, part.day_of(metric))
    return days


def parse_daily_log(text: str, facts: Iterable[Fact] = (), *, now: datetime | None = None, _today: date | None = None, _day: date | None = None,
                    _whole: bool = True) -> DailyLog:
    """Extract the explicitly stated metrics. `facts` supplies symptom/denial/period context."""
    t = normalize(text)
    now = now or datetime.now(timezone.utc)
    today = _today or user_today(now)
    day = _day or today
    if re.match(r"\s*(?:\[day \d+\]\s*)?(?:for )?yesterday\b", t, _I) or re.search(r"\byesterday'?s? (?:log|summary|day)\b", t, _I):
        day = day - timedelta(days=1)
    # A message that names one day ("on 20 September I slept 5 hours", "on the 20th") is logged on that day.
    day = stated_date(text, today) or day
    log = DailyLog(log_date=day.isoformat(), today=today.isoformat())
    log = _parse_into(log, text, t, facts)
    # "Last night I slept 6 hours": the night that ended this morning, which is how a sleep is dated. "Last night I had pizza" stays yesterday.
    if "sleep_minutes" in log.metrics and LAST_NIGHT.search(text) and day < today:
        log.days["sleep"] = (day + timedelta(days=1)).isoformat()
        if _event_metrics(log) == {"sleep"}:
            log.log_date, log.days = log.days["sleep"], {}
    if not _whole:
        return log
    named = {d for _pos, d in find_dates(text, today)}
    if len(named) >= 2:
        for metric, when in _clause_days(text, today, day).items():
            if not when:
                log.unsure_day = True
            elif when != log.log_date:
                log.days.setdefault(metric, when)
    elif not named and vague_day(text) and log.metrics:
        log.unsure_day = True
    return log


def _parse_into(log: DailyLog, text: str, t: str, facts: Iterable[Fact]) -> DailyLog:
    mt, d = log.metrics, log.domains
    facts = list(facts)
    t = _canon(t)
    whole, t = t, _drop_unreal(_told(t))

    # ---- sleep
    minutes = None
    for rx in (_SLEEP_HM, _SLEEP_HM_REV):
        m = rx.search(t)
        if m:
            minutes = int(m.group(1)) * 60 + (int(m.group(2)) if m.group(2) else 0)
            break
    if minutes is None:
        m = _SLEEP_DEC.search(t)
        if m:
            minutes = round(_num(m.group(1) or m.group(2)) * 60)
        else:
            hi = _SLEEP_HINGLISH.search(t)   # "6 ghante soya"
            if hi:
                minutes = round(_num(hi.group(1)) * 60)
    if minutes is not None and 30 <= minutes <= 18 * 60:
        mt["sleep_minutes"] = int(minutes)
        d.add("sleep")
    bed = _BEDTIME.search(t)
    if bed:
        clock = _clock(bed.group(1), bed.group(2), bed.group(3), "bed")
        if clock:
            mt["bedtime"] = clock
            d.add("sleep")
    wake = _WAKE.search(t)
    if wake:
        g = wake.groups()
        clock = _clock(g[0], g[1], g[2], "wake") if g[0] else None
        if clock is None and g[3]:
            h, _, mm = g[3].partition(":")
            clock = _clock(h, mm, g[4], "wake")
        if clock is None and g[5]:
            h, _, mm = g[5].partition(":")
            clock = _clock(h, mm, g[6], "wake")
        if clock:
            mt["wake_time"] = clock
            d.add("sleep")
    rng = _SLEEP_RANGE.search(t)
    if rng:
        a, b = rng.groups()[:3], rng.groups()[3:]
        # a bare "6 to 8" is not a clock range: each end needs a colon or am/pm
        if all(x[1] or x[2] for x in (a, b)):
            bed_c, wake_c = _clock(a[0], a[1], a[2], "bed"), _clock(b[0], b[1], b[2], "wake")
            if bed_c and wake_c:
                mt.setdefault("bedtime", bed_c)
                mt.setdefault("wake_time", wake_c)
                d.add("sleep")
                span = (int(wake_c[:2]) * 60 + int(wake_c[3:]) - int(bed_c[:2]) * 60 - int(bed_c[3:])) % 1440
                if "sleep_minutes" not in mt and 30 <= span <= 18 * 60:   # a stated duration always wins over a derived one
                    mt["sleep_minutes"] = span
                    log.estimates["sleep_minutes"] = "derived from the stated bed and wake times"
    aw = _AWAKE.search(t) or _AWAKE_PLAIN.search(t)
    if aw:
        word = (aw.group(2) or aw.group(3) or aw.group(4) or "").lower()
        n = int(aw.group(1)) if aw.group(1) else _COUNT_WORDS.get(word)
        if n is not None:
            mt["awakenings"] = n
            d.add("sleep")
    sq = _SLEEP_Q_NUM.search(t)
    if sq and 1 <= int(sq.group(1)) <= 10:
        mt["sleep_quality"] = int(sq.group(1))
        d.add("sleep")
    else:
        sw = _SLEEP_Q_WORD.search(t)
        if sw:
            mt["sleep_quality"] = _SLEEP_Q_MAP[sw.group(1).lower()]
            log.estimates["sleep_quality"] = "estimated from wording"
            d.add("sleep")

    # ---- cycle
    cd = _CYCLE_DAY.search(t)
    if cd:
        mt["cycle_day"] = int(cd.group(1) or cd.group(2))
        d.add("cycle")
    fm = _FLOW.search(t)
    if fm:
        flow = (fm.group(1) or fm.group(2)).lower()
        mt["flow"] = {"medium": "moderate", "very heavy": "heavy"}.get(flow, flow)
        d.add("cycle")
    period = [f for f in (facts if t == whole else analyze(t)) if f.concept == "period" and f.experiencer == "self"]
    if _PERIOD_END.search(t) or _PERIOD_INACTIVE.search(t):
        mt["period_active"] = False
        d.add("cycle")
        if _PERIOD_ENDED.search(t) and not (_NO_CLEAR_DAY.search(t) or _LONG_AGO.search(t)):
            mt["period_ended"] = True
    elif _PERIOD_START.search(t) or "cycle_day" in mt or "flow" in mt or any(f.assertion == "present" and f.temporal in {"current", "recent", "unknown"} for f in period):
        if not any(f.assertion == "negated" for f in period):
            mt["period_active"] = True
            d.add("cycle")
            if _PERIOD_BEGAN.search(t) and not _NO_CLEAR_DAY.search(t):
                mt["period_began"] = True
    elif any(f.assertion == "negated" for f in period):
        mt["period_active"] = False
        d.add("cycle")

    # ---- hydration
    spans: list[tuple[int, int]] = []
    total_ml, estimated = 0.0, False
    for rx in (_WATER_A, _WATER_B, _WATER_C, _WATER_D):
        for m in rx.finditer(t):
            if any(m.start() < e and s < m.end() for s, e in spans):
                continue
            spans.append((m.start(), m.end()))
            amount, unit = _num(m.group(1)), m.group(2).lower()
            if unit.startswith("l") and unit != "ml":
                total_ml += amount * 1000
            elif unit == "ml":
                total_ml += amount
            elif unit.startswith("glass") or unit.startswith("cup"):
                total_ml += amount * 250
                estimated = True
            elif unit.startswith("bottle"):
                total_ml += amount * 500
                estimated = True
                mt["water_size_guessed"] = True   # bottles differ: saved only once the person says the 500 ml guess is right
    if 50 <= total_ml <= 12000:
        mt["water_ml"] = int(round(total_ml))
        d.add("hydration")
        if estimated:
            log.estimates["water_ml"] = "glasses/cups/bottles converted at 250/250/500 ml"
    cups = 0
    drinks: list[str] = []
    seen_caf: list[tuple[int, int]] = []
    for rx, grp in ((_CAFFEINE, 1), (_CAFFEINE_B, 2)):
        for m in rx.finditer(t):
            if any(m.start() < e and s < m.end() for s, e in seen_caf):
                continue
            seen_caf.append((m.start(), m.end()))
            n = m.group(grp).lower()
            cups += int(n) if n.isdigit() else _COUNT_WORDS.get(n, 1)
            drinks.append(m.group(2 if grp == 1 else 1).lower())
    if cups:
        mt["caffeine_cups"] = cups
        mt["caffeine_drinks"] = list(dict.fromkeys(drinks))   # "chai", "tea", "coffee": the drink they named, never all called coffee
        d.add("hydration")
    nm = _NAP.search(t)
    if nm:
        mins = int(nm.group(1) or nm.group(3)) * (60 if (nm.group(2) or nm.group(4) or "").lower().startswith("h") else 1)
        if 5 <= mins <= 300:
            mt["nap_minutes"] = mins   # a nap is not the night's sleep: kept apart from sleep_minutes
            d.add("sleep")

    # ---- activity
    sm = _STEPS.search(t)
    if sm:
        steps = int(_num(sm.group(1) or sm.group(2)))
        if 0 < steps < 100000:
            mt["steps"] = steps
            d.add("activity")
    ex_total, ex_types, seen_ex = 0, [], set()
    for rx, order in ((_EX_HM_A, "hmk"), (_EX_HM_B, "khm"), (_EX_A, "mn"), (_EX_B, "nm"), (_EX_H, "hn")):
        for m in rx.finditer(t):
            key = (m.start(), m.end())
            if any(m.start() < e and s < m.end() for s, e in seen_ex):
                continue
            seen_ex.add(key)
            if order == "mn":
                mins, kind = int(m.group(1)), m.group(2)
            elif order == "nm":
                kind, mins = m.group(1), int(m.group(2))
            elif order == "hmk":
                mins, kind = round(float(m.group(1)) * 60) + int(m.group(2)), m.group(3)
            elif order == "khm":
                kind, mins = m.group(1), round(float(m.group(2)) * 60) + (int(m.group(3)) if m.group(3) else 0)
            else:
                mins, kind = round(float(m.group(1)) * 60), m.group(2)
            if 0 < mins <= 600:
                ex_total += mins
                ex_types.append(kind.lower())
    if not ex_total:
        km = _EX_KM.search(t)
        if km and 0 < float(km.group(2)) <= 100:
            ex_total = max(1, round(float(km.group(2)) * _MIN_PER_KM[km.group(1)[0].lower()]))
            ex_types.append(km.group(1).lower())
            mt["exercise_distance_km"] = float(km.group(2))
            mt["exercise_minutes_estimated"] = True
    if ex_total:
        mt["exercise_minutes"] = ex_total
        mt["exercise_types"] = list(dict.fromkeys(ex_types))
        d.add("activity")

    # ---- body / vitals
    wm = _WEIGHT.search(t)
    if wm and not _WEIGHT_WISH.search(t[max(0, wm.start() - 40):wm.end()]):
        w = float(wm.group(1))
        kg = round(w * 0.45359237, 1) if wm.group(2).lower().startswith(("lb", "pound")) else round(w, 1)
        if 20 <= kg <= 400:
            mt["weight_kg"] = kg
            d.add("body")
    hm = _HR.search(t)
    if hm and 30 <= int(hm.group(1)) <= 220:
        mt["heart_rate_bpm"] = int(hm.group(1))
        d.add("vitals")
    bp = _BP.search(t)
    if bp and 60 <= int(bp.group(1)) <= 260 and 30 <= int(bp.group(2)) <= 160:
        mt["systolic_bp"], mt["diastolic_bp"] = int(bp.group(1)), int(bp.group(2))
        d.add("vitals")
    tm = _TEMP.search(t)
    if tm:
        value, unit = float(tm.group(1)), (tm.group(2) or "").lower()
        celsius = round((value - 32) / 1.8, 1) if unit == "f" or (not unit and value > 45) else value
        if 30 <= celsius <= 43:
            mt["temperature_c"] = celsius
            d.add("vitals")
    sp = _SPO2.search(t)
    if sp and 70 <= int(sp.group(1)) <= 100:
        mt["spo2_percent"] = int(sp.group(1))
        d.add("vitals")

    # ---- mood / energy / stress
    mm = _MOOD_A.search(t) or _MOOD_B.search(t)
    if mm:
        mt["mood"] = mm.group(1).lower()
        d.add("mood")
    mn = _MOOD_NUM.search(t)
    if mn and 0 <= int(mn.group(1)) <= 10:
        mt["mood_score"] = int(mn.group(1))
        d.add("mood")
    elif (m5 := _MOOD_FIVE.search(t)):
        mt["mood_score"] = int(m5.group(1)) * 2   # kept on the 0-10 scale every other mood log uses
        mt["mood_said"] = f"{m5.group(1)}/5"      # and shown back the way they said it
        d.add("mood")
    if "mood_score" not in mt:
        fn = _FEELING_NUM.search(t)   # "feeling 7/10 today": how they feel, on the same 0-10 scale
        if fn and int(fn.group(1)) <= int(fn.group(2)):
            mt["mood_score"] = int(fn.group(1)) * (2 if fn.group(2) == "5" else 1)
            mt["mood_said"] = f"{fn.group(1)}/{fn.group(2)}"
            d.add("mood")
    if not mt.get("mood"):
        mh = _MOOD_HI.search(t)
        if mh:
            mt["mood"] = _MOOD_HI_MAP[mh.group(1).lower()]
            d.add("mood")
    en = _ENERGY_NUM.search(t)
    if en and 0 <= int(en.group(1)) <= 10:
        mt["energy_score"] = int(en.group(1))
        d.add("mood")
    ew = _ENERGY_A.search(t) or _ENERGY_B.search(t)
    if ew:
        word = ew.group(1).lower()
        mt["energy"] = {"lower": "low", "higher": "high", "reduced": "low", "ok": "okay", "drained": "low"}.get(word, word)
        d.add("mood")
    sn = _STRESS_NUM.search(t)
    if sn and 0 <= int(sn.group(1)) <= 10:
        mt["stress_score"] = int(sn.group(1))
        d.add("mood")
    else:
        sw = _STRESS_WORD.search(t)
        if sw:
            mt["stress"] = {"medium": "moderate"}.get(sw.group(1).lower(), sw.group(1).lower())
            d.add("mood")
    an = _ANXIETY_NUM.search(t)
    if an and 0 <= int(an.group(1)) <= 10:
        mt["anxiety_score"] = int(an.group(1))
        d.add("mood")
    fo = _FOCUS.search(t)
    if fo:
        mt["focus"] = fo.group(1).lower()
        d.add("mood")

    # ---- nutrition
    log.meals = _meals(t, log.meal_phrases)
    if log.meals:
        d.add("nutrition")
        foods = [f for items in log.meals.values() for f in items]
        mt["meals"] = list(dict.fromkeys(foods))
        est = _estimate_nutrition(foods, log.meal_phrases)
        if est:
            log.estimates["nutrition"] = est
    eaten = list(dict.fromkeys((m.group(1) or m.group(2)).lower() for m in _ATE_SLOT.finditer(t)
                               if (m.group(1) or m.group(2)).lower() not in log.meals))
    if eaten:
        mt["meals_eaten"] = eaten   # "had lunch": the meal is logged; what it was is optional and can be added later
        d.add("nutrition")
    skipped = list(dict.fromkeys(m.group(1).lower() for m in _SKIPPED_MEAL.finditer(t) if m.group(1).lower() not in log.meals))
    if skipped:
        mt["skipped_meals"] = skipped   # said, not guessed: "skipped breakfast" is a log of its own
        d.add("nutrition")
    cm = _CALORIES.search(t)
    if cm:
        mt["calories"] = int(cm.group(1))
        d.add("nutrition")
    pm = _PROTEIN.search(t)
    if pm:
        mt["protein_g"] = int(pm.group(1) or pm.group(2))
        d.add("nutrition")

    # ---- medication / supplements (from facts: explicit denials stay explicit)
    meds: list[str] = []
    supps: list[str] = []
    denied_meds = False
    taken_sentences: set[int] = set()
    for f in facts:
        if f.concept != "medication_use" or f.experiencer != "self":
            continue
        if f.assertion == "negated":
            denied_meds = True
        elif f.assertion == "present":
            taken_sentences.add(f.sentence_index)
            if f.detail:
                _file_med(f.detail, meds, supps)
    # "Took iron and vitamin C", "Took ibuprofen 400 mg and my levothyroxine": the verb governs a whole chain of names, but only
    # in a sentence where the semantics already confirmed that the user took something (not "Should I take iron and ...?")
    if taken_sentences:
        for i, sentence in enumerate(split_sentences(t)):
            if i in taken_sentences:
                for name in _med_chain(sentence):
                    _file_med(name, meds, supps)
    if taken_sentences and not meds and not supps:   # "took my thyroid tablet": no drug name, but a medicine taken, asked about before it is kept
        for i, sentence in enumerate(split_sentences(t)):
            mg = _MED_GENERIC.search(sentence) if i in taken_sentences else None
            if mg:
                meds.append(" ".join(w for w in (mg.group(1) or "").split() + [mg.group(2).lower()] if w))
    if supps:
        mt["supplements"] = list(dict.fromkeys(supps))
        d.add("medication")
    if meds:
        mt["medications"] = list(dict.fromkeys(meds))
        d.add("medication")
    if denied_meds and not meds and not supps:
        mt["medications"] = []
        d.add("medication")

    # ---- symptoms count as a domain when severity or a denial list is given
    if any(f.experiencer == "self" and f.assertion in {"present", "negated"} and f.concept not in {"period", "medication_use"} for f in facts):
        d.add("symptoms")
    return log


def _estimate_nutrition(foods: list[str], phrases: dict[str, list[str]] | None = None) -> dict[str, Any] | None:
    """Reference estimates only for foods Bubbles actually knows; unknown foods stay unestimated.

    With the user's own words (``phrases``) quantities and household units count ("2 rotis" is two rotis); without them
    each known food counts as one reference serving.
    """
    if phrases:
        try:
            from meal_composer import compose
            parsed = compose(", ".join(p for ps in phrases.values() for p in ps))
            if parsed["items"]:
                t = parsed["totals"]
                return {"calories": t["kcal"], "calories_low": t["kcal_low"], "calories_high": t["kcal_high"], "protein_g": t["protein_g"],
                        "from": [i["food"] for i in parsed["items"]], "not_estimated": parsed["unrecognised"],
                        "basis": "Bubbles reference estimate with the portions you said; not a measurement"}
        except Exception:  # noqa: BLE001
            pass
    try:
        from indian_food_intelligence import lookup_food
    except Exception:  # noqa: BLE001
        return None
    cal = pro = 0.0
    known, unknown = [], []
    for f in foods:
        item = lookup_food(f) or lookup_food(f.rstrip("s"))
        if item:
            cal += item["calories"]
            pro += item["protein_g"]
            known.append(item["name"])
        else:
            unknown.append(f)
    if not known:
        return None
    return {"calories": round(cal), "protein_g": round(pro, 1), "from": known, "not_estimated": unknown,
            "basis": "Bubbles reference estimate, typical single servings; not a measurement"}


# --------------------------------------------------------------------------
# Natural-language summary of what was logged (deterministic; no model call)
# --------------------------------------------------------------------------

def _duration(minutes: int) -> str:
    h, m = divmod(int(minutes), 60)
    return f"{h}h {m:02d}m" if m else f"{h}h"


def _sev_word(f: Fact) -> str:
    if f.severity is not None:
        return f"{f.severity}/10"
    return f.severity_label or ""


def _list(items: list[str]) -> str:
    items = [i for i in items if i]
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " and " + items[-1]


def short_items(log: DailyLog, *, with_days: bool = True) -> list[str]:
    """The plain items of a short log, in the person's units: "sleep 6h", "water 0.5 L", "lunch". Empty when the log holds none of them.
    An item told about another day than today says which: "sleep 6h (yesterday)", "lunch: dal chawal (on 28 December)"."""
    mt = log.metrics
    out: list[str] = []
    today = date.fromisoformat(log.today) if log.today else user_today()

    def put(text: str, metric: str) -> None:
        when = log.day_of(metric)
        if with_days and when != today.isoformat():
            try:
                text += f" ({day_phrase(when, today)})"
            except ValueError:
                pass
        out.append(text)

    if "sleep_minutes" in mt:
        put(f"sleep {_duration(mt['sleep_minutes'])}", "sleep")
    if "water_ml" in mt:
        put(f"water {mt['water_ml'] / 1000:.1f} L" if mt["water_ml"] >= 1000 else f"water {mt['water_ml']} ml", "water")
    if "steps" in mt:
        put(f"{mt['steps']:,} steps", "steps")
    if "exercise_minutes" in mt:
        kinds = mt.get("exercise_types") or []
        put(f"{mt['exercise_minutes']} min of {kinds[0]}" if len(kinds) == 1 else f"{mt['exercise_minutes']} min of exercise", "exercise")
    if mt.get("mood") or "mood_score" in mt:
        put("mood " + (mt.get("mood_said") or f"{mt['mood_score']}/10" if "mood_score" in mt else str(mt["mood"])), "mood")
    if "weight_kg" in mt:
        put(f"weight {mt['weight_kg']:g} kg", "weight")
    if mt.get("nap_minutes"):
        put(f"a {mt['nap_minutes']} min nap", "nap")
    if mt.get("caffeine_cups"):
        put(f"{mt['caffeine_cups']} cup{'s' if mt['caffeine_cups'] != 1 else ''} of {_list(mt.get('caffeine_drinks') or ['coffee or tea'])}", "caffeine")
    for slot in mt.get("skipped_meals") or []:
        put(f"skipped {slot}", f"skipped-{slot}")
    for slot, foods in log.meals.items():
        put(f"{slot if slot != 'meals' else 'meal'}: {_list(foods)}", f"meal-{slot}")
    for slot in mt.get("meals_eaten") or []:
        put(slot, f"meal-{slot}")
    return out


def summarize_log(log: DailyLog, facts: Iterable[Fact], *, saved: bool = True) -> str:
    facts = [f for f in facts if f.experiencer == "self"]
    mt = log.metrics
    opener = "Got it."   # no name: a log confirmation is not the place for it (names in every reply read as a script)
    try:
        day_word = day_phrase(log.log_date, user_today())
        day_word = day_word if day_word == "today" else "for " + day_word.removeprefix("on ")   # "I've logged for 20 September"
    except ValueError:
        day_word = f"for {log.log_date}"
    bits: list[str] = []

    cycle = []
    if mt.get("period_active") and "cycle_day" in mt:
        cycle.append(f"cycle day {mt['cycle_day']}")
    elif mt.get("period_active"):
        cycle.append("an active period")
    elif "cycle_day" in mt:
        cycle.append(f"cycle day {mt['cycle_day']}" + (" (period not active)" if mt.get("period_active") is False else ""))
    if mt.get("flow") and cycle:
        cycle = [f"{cycle[0]} with {mt['flow']} flow"]       # "cycle day 3 with moderate flow", never "...and moderate flow"
    elif mt.get("flow"):
        cycle.append(f"{mt['flow']} flow")
    positives = [f for f in facts if f.assertion == "present" and f.concept not in {"period", "medication_use"} and f.temporal in {"current", "recent", "recurring", "unknown"}]
    sym = []
    seen = set()
    for f in positives:
        if f.concept in seen:
            continue
        seen.add(f.concept)
        sev = _sev_word(f)
        label = display_name(f.concept)
        sym.append(f"{label} ({sev})" if sev else label)
    # "I've logged" only when something was saved; otherwise the reply says what was understood (the consent or setting note says why nothing was kept)
    head = f"I've logged {day_word}" if saved else f"Here's what I picked up {day_word}"
    if cycle:
        head += " as " + _list(cycle)
    if sym:
        head += (", along with " if cycle else " with ") + _list(sym)
    bits.append(head + ".")

    body = []
    if "sleep_minutes" in mt:
        extra = []
        if mt.get("bedtime") and mt.get("wake_time"):
            extra.append(f"{mt['bedtime']}–{mt['wake_time']}")
        body.append(f"you slept {_duration(mt['sleep_minutes'])}" + (f" ({', '.join(extra)})" if extra else ""))
    if "water_ml" in mt:
        approx = "about " if "water_ml" in log.estimates else ""
        body.append(f"drank {approx}{mt['water_ml'] / 1000:.1f} L of water")
    if "steps" in mt:
        body.append(f"walked {mt['steps']:,} steps")
    if "exercise_minutes" in mt:
        body.append(f"exercised for {mt['exercise_minutes']} minutes")
    if log.meals:
        body.append("ate " + _list([_list(v) if k == "meals" else f"{_list(v)} for {k}" for k, v in log.meals.items()]))
    if "weight_kg" in mt:
        body.append(f"weighed {mt['weight_kg']} kg")
    vit = []
    if "heart_rate_bpm" in mt:
        vit.append(f"heart rate {mt['heart_rate_bpm']} bpm")
    if "systolic_bp" in mt:
        vit.append(f"blood pressure {mt['systolic_bp']}/{mt['diastolic_bp']}")
    if "temperature_c" in mt:
        vit.append(f"temperature {mt['temperature_c']} °C")
    if vit:
        body.append("recorded " + _list(vit))
    if mt.get("supplements"):
        body.append("took " + _list(mt["supplements"]))
    if mt.get("medications"):
        body.append("took " + _list(mt["medications"]))
    mood = []
    if mt.get("mood"):
        mood.append(f"a {mt['mood']} mood")
    if mt.get("energy"):
        mood.append(f"{mt['energy']} energy")
    if mt.get("stress") or "stress_score" in mt:
        mood.append(f"stress {mt.get('stress') or str(mt['stress_score']) + '/10'}")
    if mood:
        body.append("reported " + _list(mood))
    if body:
        bits.append("You " + _list([b.replace("you ", "", 1) if b.startswith("you ") else b for b in body]) + ".")

    denied = list(dict.fromkeys(display_name(f.concept) for f in facts if f.assertion == "negated" and f.concept not in {"medication_use", "period"}))
    if denied:
        bits.append("You also told me you have no " + _list(denied) + ", so I've noted those as not present.")
    if mt.get("medications") == [] and not mt.get("supplements"):
        bits.append("I've noted that you took no medication.")
    return " ".join([opener] + bits)
