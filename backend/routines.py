"""Automation that saves taps (plan 5.7): one-tap shortcuts, and reminders that follow the person instead of nagging.

* **Repeat yesterday.** If yesterday had a pattern of drinks or meals and today has none yet, Bubbles offers to log the same again. It is shown as a
  draft and saved only when the person taps; the server rebuilds the draft from the person's own logs at the moment of the tap, so nothing a browser
  sends is ever saved. Alcohol is never repeated for someone, and a person whose care team restricts fluids is never offered drinks.
* **Your usual.** The same drink at about the same time on 5 of the last 7 days becomes a shortcut ("Your usual 250 ml of tea around 8:00 am?"),
  offered from shortly before that time until a few hours after, and only when it has not been logged yet today.
* **Adaptive reminders.** A water reminder moves to about 15 minutes before the person's own median first drink, only later than their quiet hours end,
  and only when they turned water reminders on. A water or wind-down reminder that was ignored 5 times in a row is paused, and Bubbles asks once
  whether to keep it. Medicine reminders are never changed here: their times belong to whoever prescribed them.

State is one signed ``reminder_state`` document per person (counts and times, no text). Pure functions first, then the functions that read and write.
"""
from __future__ import annotations

import hashlib
import math
from datetime import date, datetime, timedelta, timezone
from statistics import median
from typing import Any

import doc_store
import wellness_common as W
from health_logs import DOMAINS, list_domain, save_domain

STATE_KIND, STATE_KEY = "reminder_state", "me"
DAYS = 7
ROUTINE_DAYS = 5               # of the last 7
ROUTINE_SPREAD_MIN = 45        # the same log within this many minutes of the median counts as "about the same time"
ROUTINE_EARLY_MIN, ROUTINE_LATE_MIN = 30, 180   # a shortcut shows from this long before the usual time until this long after it
MAX_REPEAT = 8                 # entries in one repeat draft
MIN_PATTERN = 2                # yesterday needs at least this many entries to be a pattern
IGNORED_LIMIT = 5
IGNORED_AFTER_H = 3            # a reminder younger than this is not "ignored" yet
LEARN_DAYS = 7                 # first drinks needed before a water reminder follows the person
LEAD_MIN = 15
KINDS = ("water", "winddown")  # medicine reminders are never moved or paused here
NEVER_REPEAT = frozenset({"alcohol"})


def _stamp(entry: dict[str, Any], off: int) -> tuple[str, int] | None:
    """(local day, local minute of the day) of a log, or None when it has no clock time (a bare date, stored at midnight, is not a time)."""
    raw = str(entry.get("date") or "")
    if len(raw) <= 10:
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    if parsed.astimezone(timezone.utc).time() == datetime.min.time():
        return None   # a log saved with a date only is stored at exactly midnight UTC: that is not a time the person had a drink
    local = W.local_now(parsed, off)
    return local.date().isoformat(), local.hour * 60 + local.minute


def _sid(*parts: Any) -> str:
    return hashlib.sha256("|".join(str(p) for p in parts).encode()).hexdigest()[:12]


def _clock(minute: int) -> str:
    h, m = divmod(int(minute), 60)
    return f"{(h % 12) or 12}:{m:02d} {'am' if h < 12 else 'pm'}"


# --- drinks and meals as plain rows (pure) -------------------------------------------------------------------------------------------

def drinks(entries: list[dict[str, Any]], off: int, normalize) -> list[dict[str, Any]]:
    """[{day, minute, type, volume}] for the drinks that may be repeated: a real volume, a clock time, and never alcohol."""
    out = []
    for e in entries:
        stamp, kind = _stamp(e, off), normalize(e.get("type"))
        try:
            volume = float(e.get("volume"))
        except (TypeError, ValueError):
            continue
        if stamp and kind not in NEVER_REPEAT and math.isfinite(volume) and 0 < volume <= 5000:
            out.append({"day": stamp[0], "minute": stamp[1], "type": kind, "volume": round(volume)})
    return out


def meals(entries: list[dict[str, Any]], off: int) -> list[dict[str, Any]]:
    out = []
    for e in entries:
        stamp, text = _stamp(e, off), " ".join(str(e.get("description") or "").split())[:200]
        if stamp and text:
            row: dict[str, Any] = {"day": stamp[0], "minute": stamp[1], "description": text}
            if isinstance(e.get("calories"), (int, float)) and not isinstance(e.get("calories"), bool):
                row["calories"] = float(e["calories"])
            if e.get("meal_type"):
                row["meal_type"] = str(e["meal_type"])[:30]
            out.append(row)
    return out


def repeat_drinks(rows: list[dict[str, Any]], today: str, yesterday: str) -> dict[str, Any] | None:
    """Yesterday's drinks as a draft, when today has none and yesterday had a pattern."""
    if any(r["day"] == today for r in rows):
        return None
    past = sorted((r for r in rows if r["day"] == yesterday), key=lambda r: r["minute"])[:MAX_REPEAT]
    if len(past) < MIN_PATTERN:
        return None
    total = sum(r["volume"] for r in past)
    entries = [{"volume": r["volume"], "type": r["type"]} for r in past]
    return {"id": _sid("repeat", "hydration", entries), "kind": "repeat", "domain": "hydration", "label": "Repeat yesterday's drinks",
            "detail": f"{len(past)} drinks, {total:,} ml in all. Nothing is saved until you tap.", "entries": entries}


def repeat_meals(rows: list[dict[str, Any]], today: str, yesterday: str) -> dict[str, Any] | None:
    if any(r["day"] == today for r in rows):
        return None
    past = sorted((r for r in rows if r["day"] == yesterday), key=lambda r: r["minute"])[:MAX_REPEAT]
    if len(past) < MIN_PATTERN:
        return None
    entries = [{k: v for k, v in r.items() if k in ("description", "calories", "meal_type")} for r in past]
    return {"id": _sid("repeat", "nutrition", entries), "kind": "repeat", "domain": "nutrition", "label": "Repeat yesterday's meals",
            "detail": f"{len(past)} meals. Nothing is saved until you tap.", "entries": entries}


def usual_drinks(rows: list[dict[str, Any]], today: str, now_minute: int) -> list[dict[str, Any]]:
    """Drinks logged at about the same time on 5 of the last 7 days that have not been logged yet today, while their time is near."""
    first_day = (date.fromisoformat(today) - timedelta(days=DAYS)).isoformat()
    groups: dict[tuple[str, int], dict[str, int]] = {}
    for r in rows:
        if first_day <= r["day"] < today:
            groups.setdefault((r["type"], r["volume"]), {}).setdefault(r["day"], r["minute"])   # the first of that drink on a day
    logged_today = {(r["type"], r["volume"]) for r in rows if r["day"] == today}
    out = []
    for (kind, volume), days in sorted(groups.items()):
        if len(days) < ROUTINE_DAYS or (kind, volume) in logged_today:
            continue
        usual = int(median(days.values()))
        if any(abs(m - usual) > ROUTINE_SPREAD_MIN for m in days.values()) or not usual - ROUTINE_EARLY_MIN <= now_minute <= usual + ROUTINE_LATE_MIN:
            continue
        entries = [{"volume": volume, "type": kind}]
        out.append({"id": _sid("usual", "hydration", entries, usual), "kind": "routine", "domain": "hydration", "label": f"Your usual {volume} ml of {kind.replace('_', ' ')}",
                    "detail": f"You log it at about {_clock(usual)} on most days. Nothing is saved until you tap.", "entries": entries})
    return out[:2]


# --- reminders (pure) --------------------------------------------------------------------------------------------------------------------

def ignored_in_a_row(notes: list[dict[str, Any]], kind: str, now: datetime, since: str | None = None) -> int:
    """How many of the newest reminders of this kind, one after another, were never opened. Reminders younger than a few hours do not count yet."""
    rows = sorted((n for n in notes if n.get("kind") == kind and (not since or str(n.get("created_at")) > since)), key=lambda n: str(n.get("created_at")), reverse=True)
    count = 0
    for n in rows:
        try:
            made = datetime.fromisoformat(str(n["created_at"]).replace("Z", "+00:00"))
        except (KeyError, ValueError):
            break
        if (now - made) < timedelta(hours=IGNORED_AFTER_H):
            continue
        if n.get("read"):
            break
        count += 1
    return count


def water_wake(first_drinks: dict[str, int], quiet_end: int) -> int | None:
    """The minute a water reminder plan should start from: 15 minutes before the person's median first drink, never earlier than their quiet hours end.
    None until there are 7 days of first drinks."""
    if len(first_drinks) < LEARN_DAYS:
        return None
    return max(quiet_end, int(median(first_drinks.values())) - LEAD_MIN)


def first_drinks(rows: list[dict[str, Any]], today: str, days: int = 14) -> dict[str, int]:
    """The minute of each day's first drink, for the last two weeks. (Alcohol is not in ``rows``.)"""
    cutoff = (date.fromisoformat(today) - timedelta(days=days)).isoformat()
    out: dict[str, int] = {}
    for r in sorted(rows, key=lambda r: (r["day"], r["minute"])):
        if cutoff <= r["day"] < today:
            out.setdefault(r["day"], r["minute"])
    return out


def question(kind: str) -> dict[str, Any]:
    word = "water" if kind == "water" else "wind-down"
    return {"ref": f"reminder:{kind}", "kind": "question", "area": "water" if kind == "water" else "sleep", "sensitive": False, "quiet_days": 30,
            "text": f"The last {IGNORED_LIMIT} {word} reminders went unopened, so Bubbles has paused them. Do you want them to keep coming?",
            "value": 0.5, "confidence": 0.9,
            "ask": {"options": [{"id": "keep", "label": "Keep them on"}, {"id": "stop", "label": "Turn them off"}]},
            "why": {"evidence": f"The last {IGNORED_LIMIT} {word} reminders were not opened.", "sure": "This is a count of reminders.",
                    "note": "Nothing changes until you answer, and you can change this any time in Settings.", "sources": []}}


# --- the person's documents ----------------------------------------------------------------------------------------------------------

def load_state(db: Any, uid: str) -> dict[str, Any]:
    state = doc_store.get(db, uid, STATE_KIND, STATE_KEY)
    return state if isinstance(state, dict) else {}


def is_paused(state: dict[str, Any], kind: str) -> bool:
    return bool((state.get(kind) or {}).get("paused"))


def learned_wake(state: dict[str, Any]) -> int | None:
    wake = (state.get("water") or {}).get("wake")
    return wake if isinstance(wake, int) and not isinstance(wake, bool) and 0 <= wake < 24 * 60 else None


def review_reminders(db: Any, uid: str, now: datetime, off: int, settings: dict[str, Any], rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The inspector's look at reminders: pause what was ignored five times in a row, learn when the person has their first drink, and return the one
    question to ask (once per pause). Only reminders the person turned on are touched."""
    import notifications
    state = load_state(db, uid)
    before = repr(state)
    notes = notifications.list_notifications(db, uid, limit=200)["notifications"]
    asked: list[dict[str, Any]] = []
    for kind in KINDS:
        mine = dict(state.get(kind) or {})
        if not settings["types"].get(kind, True):
            mine["paused"] = False
        else:
            if not mine.get("paused") and ignored_in_a_row(notes, kind, now, mine.get("since")) >= IGNORED_LIMIT:
                mine.update(paused=True, asked=False)
            if mine.get("paused") and not mine.get("asked"):
                asked.append(question(kind))
        if mine:
            state[kind] = mine
    quiet = settings["quiet_hours"]
    quiet_end = W.parse_hhmm(quiet["end"]) if quiet.get("enabled") else 7 * 60
    wake = water_wake(first_drinks(rows, W.local_now(now, off).date().isoformat()), quiet_end)
    water = dict(state.get("water") or {})
    if settings["types"].get("water", True) and wake is not None:
        water["wake"] = wake
    else:
        water.pop("wake", None)
    if water:
        state["water"] = water
    if repr(state) != before:
        doc_store.put(db, uid, STATE_KIND, STATE_KEY, state)
    return asked


def mark_asked(db: Any, uid: str, kinds: list[str]) -> None:
    state = load_state(db, uid)
    for kind in kinds:
        if kind in KINDS:
            state.setdefault(kind, {})["asked"] = True
    if kinds:
        doc_store.put(db, uid, STATE_KIND, STATE_KEY, state)


def answer(db: Any, uid: str, kind: str, option: str, now: datetime) -> str:
    """The person's answer to "keep them coming?". Keep: they start again and the count begins from now. Turn off: the switch in Settings goes off."""
    import notifications
    if kind not in KINDS or option not in ("keep", "stop"):
        raise ValueError("option")
    state = load_state(db, uid)
    mine = state.setdefault(kind, {})
    mine.update(paused=False, asked=True, since=now.isoformat())
    doc_store.put(db, uid, STATE_KIND, STATE_KEY, state)
    if option == "stop":
        settings = notifications.load_settings(db, uid)
        settings["types"][kind] = False
        notifications.save_settings(db, uid, settings)
        return "Okay, I have turned them off. You can turn them back on in Settings."
    return "Okay, they will keep coming."


# --- shortcuts ---------------------------------------------------------------------------------------------------------------------------

def shortcuts(db: Any, uid: str, now: datetime, off: int, *, fluid_restricted: bool = False) -> list[dict[str, Any]]:
    """The one-tap shortcuts that fit this moment (at most four). Rebuilt from the person's own logs every time it is asked."""
    import hydration_engine as H
    today = W.local_now(now, off).date()
    day, yesterday = today.isoformat(), (today - timedelta(days=1)).isoformat()
    minute = W.local_now(now, off).hour * 60 + W.local_now(now, off).minute
    out: list[dict[str, Any]] = []
    if not fluid_restricted:
        rows = drinks(list_domain(db, "hydration", DOMAINS["hydration"], uid, DAYS + 2)["entries"], off, H.normalize_type)
        out += usual_drinks(rows, day, minute)
        out += [s for s in (repeat_drinks(rows, day, yesterday),) if s]
    out += [s for s in (repeat_meals(meals(list_domain(db, "nutrition", DOMAINS["nutrition"], uid, 3)["entries"], off), day, yesterday),) if s]
    return out[:4]


def log_shortcut(db: Any, uid: str, shortcut_id: str, now: datetime, off: int, *, fluid_restricted: bool = False) -> dict[str, Any]:
    """Save a shortcut the person tapped. The entries are rebuilt here from their logs: an id that is not one of this moment's shortcuts saves nothing."""
    found = next((s for s in shortcuts(db, uid, now, off, fluid_restricted=fluid_restricted) if s["id"] == shortcut_id), None)
    if not found:
        raise LookupError("shortcut")
    stamp = now.astimezone(timezone.utc).isoformat()
    for entry in found["entries"]:
        save_domain(db, found["domain"], DOMAINS[found["domain"]], uid, {**entry, "date": stamp})
    return {"status": "success", "logged": len(found["entries"]), "domain": found["domain"]}
