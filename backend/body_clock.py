"""Body clock: a person's own chronotype and best hours, in words, from their own sleep logs. Never a score, never a diagnosis.

The method is the mid-point of sleep on free days from the Munich ChronoType Questionnaire (Roenneberg et al., J Biol Rhythms 2003),
read from logged bedtimes and wake times instead of a questionnaire:

  * mid-sleep of a night = bedtime + half the time in bed;
  * free days are the weekdays the person has off (Saturday and Sunday unless they choose others); a night belongs to the day it ends on;
  * MSF = the usual mid-sleep on free days, MSW the same on work days (medians, so one late party does not move them);
  * sleep debt: people oversleep on free days to catch up, which pushes MSF later. When free-day sleep is longer than the week's
    average, half of the extra is taken off: MSFsc = MSF - (SDf - SDweek) / 2, with SDweek the week's average sleep length;
  * social jet lag = MSF - MSW, spoken only when it is over an hour.

A guess is never made. Under 14 nights that have a bedtime and a wake time, or under 4 of them on free days, the answer is a gap
("6 more nights to go"). The setup answer "when do you feel most like yourself" is only context for that gap: it never sets the word,
which is the Person Model rule (a prior can never decide alone). Workout times are the times the person logged a workout, and the sleep
that follows is compared only between days they logged a workout, because a day with nothing logged is unknown, not "no workout".

Pure functions over plain rows, plus two thin loaders. Storage needs no schema change: the free days are a signed ``body_clock_prefs`` document.
"""
from __future__ import annotations

import math
import statistics
from datetime import date, datetime, timedelta, timezone
from typing import Any

import doc_store
import notifications as N
import sleep_engine as S
import wellness_common as W
from wellness_common import fmt_hhmm

WINDOW_DAYS = 60
MIN_NIGHTS = 14           # nights with a bedtime and a wake time
MIN_FREE_NIGHTS = 4       # of those, nights that ended on a free day
MIN_WORK_NIGHTS = 3       # needed to take the work-day side (social jet lag, the sleep-debt correction)
MIN_SLEEP_MIN, MAX_SLEEP_MIN = 120, 960   # a bedtime and wake time that give under 2 h or over 16 h are a typo, not a night
EARLY_BELOW, LATE_FROM = 3 * 60, 5 * 60   # corrected mid-sleep on free days: before 03:00 early, 05:00 or later late   [BUBBLES]
JET_LAG_OVER_MIN = 60
CAFFEINE_HOURS_BEFORE_BED = 8             # a 2023 meta-analysis suggests about 8.8; 8 is the plain round number          [LIT/BUBBLES]
CAFFEINE_ROUND_MIN = 15
MIN_WORKOUTS = 4
MIXED_OVER_MIN = 120                      # workout times that sit further than this from their middle are "different times of day", with no usual time
EVENING_FROM = 18 * 60                    # a workout logged at or after 18:00 local counts as an evening one
DEFAULT_OFF = (5, 6)                      # Saturday and Sunday (Monday is 0)
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
PRIOR_WORDS = {"early_morning": "in the early morning", "daytime": "during the day", "evening": "in the evenings", "late_night": "late at night"}
DISCLAIMER = ("This is a tendency in your own sleep logs, not a medical result. Bubbles can't detect sleep disorders; "
              "if sleep problems keep going, a clinician is the right person to ask.")
WORDS = {
    "early": "Your body clock runs early. On free days the middle of your sleep is around {t}.",
    "between": "Your body clock sits in between. On free days the middle of your sleep is around {t}.",
    "late": "Your body clock runs late. On free days the middle of your sleep is around {t}.",
}


# --- clock arithmetic (minutes after midnight, wrap-around safe) -------------------------------------------------------------

def _center(values: list[float]) -> float:
    angles = [v * 2 * math.pi / 1440 for v in values]
    return (math.atan2(sum(map(math.sin, angles)), sum(map(math.cos, angles))) * 1440 / (2 * math.pi)) % 1440


def _diff(a: float, b: float) -> float:
    """a - b on the clock, between -720 and 720 (00:30 minus 23:30 is +60)."""
    return ((a - b + 720) % 1440) - 720


def usual(values: list[float]) -> float:
    """The middle value of clock times, wrap-around safe: 23:50, 00:05 and 00:20 give 00:05."""
    centre = _center(values)
    offsets = sorted(_diff(v, centre) for v in values)
    n = len(offsets)
    return (centre + (offsets[n // 2] if n % 2 else (offsets[n // 2 - 1] + offsets[n // 2]) / 2)) % 1440


def _clock(minutes: float, step: int = 1) -> str:
    return fmt_hhmm(round(minutes / step) * step)


def _hours(minutes: float) -> str:
    h = round(abs(minutes) / 30) / 2
    return f"{h:g}"


# --- the nights ------------------------------------------------------------------------------------------------------------

def timed_nights(rows: list[dict]) -> list[dict[str, Any]]:
    """Nights with both a bedtime and a wake time, and what the times say: length, mid-sleep and the weekday the night ended on."""
    out = []
    for r in rows:
        if not (r.get("bedtime") and r.get("wake")):
            continue
        bed, wake = W.parse_hhmm(r["bedtime"]), W.parse_hhmm(r["wake"])
        length = (wake - bed) % 1440
        if not MIN_SLEEP_MIN <= length <= MAX_SLEEP_MIN:
            continue
        out.append({"date": r["date"], "bed": bed, "wake": wake, "length": length, "mid": (bed + length / 2) % 1440,
                    "weekday": date.fromisoformat(r["date"]).weekday()})
    return out


def normalize_off(value: Any) -> list[int]:
    """The free weekdays as a sorted list of 0 (Monday) to 6. Anything else is an input error the router words."""
    if not isinstance(value, list) or not 1 <= len(value) <= 7 or not all(isinstance(d, int) and not isinstance(d, bool) and 0 <= d <= 6 for d in value):
        raise W.InputError("choose at least one free day, Monday to Sunday")
    return sorted(set(value))


def _days_phrase(off: list[int]) -> str:
    names = [WEEKDAYS[d] + "s" for d in off]
    return " and ".join(names) if len(names) <= 2 else ", ".join(names[:-1]) + " and " + names[-1]


def _count(n: int, noun: str) -> str:
    return f"{n} {noun}" if n == 1 else f"{n} {noun}s"


def _gap(timed: int, logged: int, free: int, off: list[int]) -> dict[str, Any]:
    nights_to_go, free_to_go = max(0, MIN_NIGHTS - timed), max(0, MIN_FREE_NIGHTS - free)
    to_go = max(nights_to_go, free_to_go)
    detail = []
    if logged > timed:
        detail.append(f"A night counts when it has a bedtime and a wake time: {timed} of your {logged} do.")
    elif logged == 0:
        detail.append("Log a bedtime and a wake time with each night.")
    if free_to_go and off:
        detail.append(f"At least {free_to_go} of them need to end on a free day ({_days_phrase(off)}).")
    return {"text": f"{_count(to_go, 'more night')} to go", "nights_to_go": to_go, "free_nights_to_go": free_to_go, "detail": " ".join(detail)}


# --- the estimate -----------------------------------------------------------------------------------------------------------

def chronotype(nights: list[dict], off: list[int]) -> dict[str, Any] | None:
    """MSF, MSW, the corrected MSFsc and the word, or None when there are too few nights on either side of the gate."""
    free = [n for n in nights if n["weekday"] in off]
    work = [n for n in nights if n["weekday"] not in off]
    if len(nights) < MIN_NIGHTS or len(free) < MIN_FREE_NIGHTS:
        return None
    msf = usual([n["mid"] for n in free])
    sd_free = statistics.median(n["length"] for n in free)
    corrected, msw, sd_work = False, None, None
    msfsc = msf
    if len(work) >= MIN_WORK_NIGHTS and off and len(off) < 7:
        msw = usual([n["mid"] for n in work])
        sd_work = statistics.median(n["length"] for n in work)
        sd_week = (len(off) * sd_free + (7 - len(off)) * sd_work) / 7
        if sd_free > sd_week:
            msfsc, corrected = (msf - (sd_free - sd_week) / 2) % 1440, True
    rel = (msfsc - 15 * 60) % 1440 + 15 * 60   # a day that starts at 15:00, so night sleepers sit together and day sleepers read as late
    word = "early" if rel < 1440 + EARLY_BELOW else "late" if rel >= 1440 + LATE_FROM else "between"
    return {"word": word, "msf": msf, "msfsc": msfsc, "msw": msw, "corrected": corrected, "free": len(free), "work": len(work),
            "jet_lag": _diff(msf, msw) if msw is not None else None}


def _caffeine(nights: list[dict]) -> dict[str, Any]:
    bed = usual([n["bed"] for n in nights])
    cutoff = (math.floor((bed - CAFFEINE_HOURS_BEFORE_BED * 60) / CAFFEINE_ROUND_MIN) * CAFFEINE_ROUND_MIN) % 1440
    return {"cutoff": fmt_hhmm(cutoff), "bedtime": fmt_hhmm(bed),
            "text": f"A last coffee or tea by about {fmt_hhmm(cutoff)} leaves about {CAFFEINE_HOURS_BEFORE_BED} hours before your usual bedtime, {fmt_hhmm(bed)}."}


def _light(nights: list[dict]) -> dict[str, Any]:
    wake = usual([n["wake"] for n in nights])
    return {"time": fmt_hhmm(wake),
            "text": f"Daylight soon after you wake, around {fmt_hhmm(wake)}, is one of the main signals that sets the body clock. "
                    "A few minutes outside or by a bright window is enough."}


def workouts(sessions: list[tuple[str, int]], sleep_rows: list[dict]) -> dict[str, Any]:
    """``sessions``: (day the workout was logged for, minute of the local day it was logged). Only the times a person logged and the sleep
    that followed; the sleep comparison needs days with a workout in both groups, because a day with nothing logged is not "no workout"."""
    if len(sessions) < MIN_WORKOUTS:
        return {"usual_time": None, "sessions": len(sessions), "sleep_after": None,
                "gap": f"{_count(MIN_WORKOUTS - len(sessions), 'more workout')} logged to see when you usually train."}
    usual_at = usual([m for _, m in sessions])
    spread = statistics.median(abs(_diff(m, usual_at)) for _, m in sessions)
    steady = spread <= MIXED_OVER_MIN
    hours = {r["date"]: r["hours"] for r in sleep_rows}
    evening = sorted({d for d, m in sessions if m >= EVENING_FROM})
    earlier = sorted({d for d, _ in sessions} - set(evening))

    def after(days: list[str]) -> list[float]:
        return [hours[n] for n in ((date.fromisoformat(d) + timedelta(days=1)).isoformat() for d in days) if n in hours]

    found = S.compare("an evening workout that day", after(evening), after(earlier))
    text = f"You usually log a workout around {fmt_hhmm(usual_at)}." if steady else "You log your workouts at quite different times of day."
    return {"usual_time": fmt_hhmm(usual_at) if steady else None, "sessions": len(sessions), "evening_days": len(evening), "sleep_after": found,
            "text": text, "gap": None if found else "Not enough workouts at different times of day yet to see how your sleep follows."}


# --- the view ---------------------------------------------------------------------------------------------------------------

def view(sleep_rows: list[dict], *, off: list[int], prior: str | None = None, sessions: list[tuple[str, int]] | None = None) -> dict[str, Any]:
    """The whole answer. ``sleep_rows`` are ``sleep_engine.nightly`` rows; ``sessions`` is None when the workout side could not be read."""
    nights = timed_nights(sleep_rows)
    free = sum(1 for n in nights if n["weekday"] in off)
    out: dict[str, Any] = {"status": "success", "ready": False, "window_days": WINDOW_DAYS, "off_weekdays": off, "disclaimer": DISCLAIMER,
                           "counts": {"logged": len(sleep_rows), "timed": len(nights), "free": free},
                           "need": {"nights": MIN_NIGHTS, "free_nights": MIN_FREE_NIGHTS},
                           "chronotype": None, "social_jet_lag": None, "caffeine": None, "light": None, "workouts": None, "gap": None,
                           "prior": {"answer": prior, "text": f"You told Bubbles you feel most like yourself {PRIOR_WORDS[prior]}. "
                                                              "Your logs will show whether your body clock agrees."} if prior in PRIOR_WORDS else None}
    found = chronotype(nights, off)
    if found is None:
        out["gap"] = _gap(len(nights), len(sleep_rows), free, off)
        return out
    out["ready"], out["prior"] = True, None   # the answer is from the logs; the setup answer has done its only job, saying what to expect
    mid = _clock(found["msfsc"])
    out["chronotype"] = {"word": found["word"], "mid_sleep": mid, "free_nights": found["free"], "work_nights": found["work"],
                         "corrected": found["corrected"], "text": WORDS[found["word"]].format(t=mid)}
    lag = found["jet_lag"]
    if lag is not None and abs(lag) > JET_LAG_OVER_MIN:
        way = "later" if lag > 0 else "earlier"
        out["social_jet_lag"] = {"hours": float(_hours(lag)), "direction": way,
                                 "text": f"Your sleep sits about {_hours(lag)} hours {way} on free days than on work days. "
                                         "That gap is often called social jet lag."}
    out["caffeine"], out["light"] = _caffeine(nights), _light(nights)
    out["workouts"] = workouts(sessions, sleep_rows) if sessions is not None else None
    return out


# --- loaders -----------------------------------------------------------------------------------------------------------------

def load_off(db: Any, uid: str) -> list[int]:
    saved = (doc_store.get(db, uid, "body_clock_prefs", "me") or {}).get("off_weekdays")
    try:
        return normalize_off(saved) if saved is not None else list(DEFAULT_OFF)
    except W.InputError:   # a hand-edited document must never break the page
        return list(DEFAULT_OFF)


def save_off(db: Any, uid: str, days: Any) -> list[int]:
    off = normalize_off(days)
    doc_store.put(db, uid, "body_clock_prefs", "me", {"off_weekdays": off})
    return off


def _prior(db: Any, uid: str) -> str | None:
    answer = ((doc_store.get(db, uid, "onboarding", "v1") or {}).get("answers") or {}).get("chronotype")
    return answer if answer in PRIOR_WORDS else None


def _sessions(db: Any, uid: str, today: date, offset_min: int) -> list[tuple[str, int]]:
    """Workouts logged in the window, as (day, minute of the local day they were logged). A workout logged for a different day than the
    one it was written on (a late entry) says nothing about when the person trained, so it is left out."""
    since = (today - timedelta(days=WINDOW_DAYS)).isoformat()
    out = []
    for doc in doc_store.list_docs(db, uid, "workout_log", limit=WINDOW_DAYS + 10):
        day = str(doc.get("key") or "")
        if day < since:
            continue
        for s in (doc.get("payload") or {}).get("sessions", []):
            try:
                at = datetime.fromisoformat(str(s["ts"])).astimezone(timezone.utc) + timedelta(minutes=offset_min)
            except (KeyError, TypeError, ValueError):
                continue
            if at.date().isoformat() == day:
                out.append((day, at.hour * 60 + at.minute))
    return out


def for_person(db: Any, uid: str, tz_offset_minutes: int | None = None) -> dict[str, Any]:
    offset = W.tz_offset(tz_offset_minutes) if tz_offset_minutes is not None else N.load_settings(db, uid)["tz_offset_minutes"]
    today = W.local_now(datetime.now(timezone.utc), offset).date()
    rows = [n for n in S.nightly(S.load_entries(db, uid, WINDOW_DAYS + 2), S.load_details(db, uid), today)
            if n["date"] >= (today - timedelta(days=WINDOW_DAYS - 1)).isoformat()]
    try:
        sessions = _sessions(db, uid, today, offset)
    except Exception:  # noqa: BLE001 - the workout side failing leaves a gap there, never blanks the clock
        sessions = None
    return view(rows, off=load_off(db, uid), prior=_prior(db, uid), sessions=sessions)
