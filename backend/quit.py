"""Quit support: plans, check-ins, urge logs and the progress maths (Renovation 2, Phase Q). Only the habit the person chose, only what they typed.

Stored as signed documents under the person's own account (``doc_store``, no schema change):

  * ``quit_prefs`` / ``me``             whether Quit shows in the menu and what it is called ("Quit" or "Habits")
  * ``quit_plan``  / habit              the goal, the person's own reasons, if-then plans, the price they spend, the alcohol screen result
  * ``quit_log``   / ``<habit>:<YYYY-MM>``   one document per habit per month: ``days[date] = {s, n?, u?: [urges], w?}``

Rules this module keeps (tests pin each one):

  * NO RESET. There is no "days since" counter. Progress is days on track this month, the longest run, money not spent and (alcohol) units this
    week against the goal. A slip is one mark on one day; the next day starts fresh and nothing earlier is taken away.
  * MISSING IS A GAP. Only a day the person checked in counts. A day with no check-in is "not checked in" and is never read as on track.
  * PRIVATE. Nothing here is read by Orbit, partner sharing, a prompt, a phone notification, an email or the lock screen. The inspector reads
    only ``inspector_view`` (counts and fixed milestones, shown in the app); the association engine reads only ``daily_series`` and its
    sentences never reach chat (``association_insights.PRIVATE_SERIES``).
  * CONSENT. Every read and write needs a current yes to ``quit_support``. Withdrawing it deletes everything (consent._after_change).
  * FREE TEXT is safety-checked before it is stored (``quit_safety.text_problem``).
"""
from __future__ import annotations

import re
from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
from typing import Any

import consent
import doc_store
import quit_safety as Q
import wellness_common as W
from wellness_common import InputError

PURPOSE = "quit_support"
PREFS, PLAN, LOG = "quit_prefs", "quit_plan", "quit_log"
KINDS = (PREFS, PLAN, LOG)
MAX_REASONS, MAX_IF_THEN, MAX_TEXT = 5, 3, 140
MAX_URGES_PER_DAY = 30
BACK_DAYS = 7                 # a check-in can be made for today or up to a week back
MONTH_RX = re.compile(r"^\d{4}-\d{2}$")
HARD_SLIP_DAYS, HARD_URGE_DAYS, HARD_URGE_AT = 2, 3, 8   # a hard week: slips on 2 of the last 7 days, or an urge of 8 or more on 3 of them
WINDOW_MIN_URGES, WINDOW_MIN_DAYS, WINDOW_SHARE = 10, 6, 0.4   # a risk window is said only after this many urges on this many days, with this share in one window
MAX_MONEY = 100_000
MAX_UNITS_WEEK = 200


def allowed(db: Any, uid: str) -> bool:
    return consent.is_granted(db, uid, PURPOSE)


def today_for(db: Any, uid: str, now: datetime | None = None) -> date:
    off = W.request_tz()
    if off is None:
        import notifications
        off = notifications.load_settings(db, uid)["tz_offset_minutes"]
    return W.local_now(now or datetime.now(timezone.utc), W.tz_offset(off)).date()


# ---- prefs --------------------------------------------------------------------------------------------------------------------------------

def load_prefs(db: Any, uid: str) -> dict[str, Any]:
    doc = doc_store.get(db, uid, PREFS, "me") or {}
    return {"shown": doc.get("shown") if isinstance(doc.get("shown"), bool) else None, "name": doc.get("name") if doc.get("name") in ("Quit", "Habits") else "Quit"}


def save_prefs(db: Any, uid: str, shown: Any, name: Any) -> dict[str, Any]:
    if shown is not None and not isinstance(shown, bool):
        raise InputError("shown must be true or false")
    if name not in ("Quit", "Habits"):
        raise InputError("name must be Quit or Habits")
    doc_store.put(db, uid, PREFS, "me", {"shown": shown, "name": name})
    return load_prefs(db, uid)


def menu(db: Any, uid: str, experience: dict[str, Any] | None) -> dict[str, Any]:
    """Whether Quit is in this person's menu: a male profile sees it where a female profile sees Cycle, anyone else only after turning it on.
    ``shown`` false hides it everywhere (Settings can bring it back). Never raises: a failed read leaves the menu as it was."""
    try:
        prefs = load_prefs(db, uid)
        male = ((experience or {}).get("anatomy") or {}).get("base") == "male"
        shown = prefs["shown"] if prefs["shown"] is not None else male
        return {"shown": bool(shown), "name": prefs["name"]}
    except Exception:  # noqa: BLE001
        return {"shown": False, "name": "Quit"}


# ---- text ---------------------------------------------------------------------------------------------------------------------------------

def _clean_text(value: Any, label: str) -> str:
    if not isinstance(value, str):
        raise InputError(f"{label} must be text")
    out = " ".join(value.split())
    if not out:
        raise InputError(f"{label} cannot be empty")
    if len(out) > MAX_TEXT:
        raise InputError(f"{label} must be {MAX_TEXT} characters or fewer")
    return out


# ---- plans --------------------------------------------------------------------------------------------------------------------------------

def load_plans(db: Any, uid: str) -> dict[str, dict[str, Any]]:
    docs = doc_store.list_docs(db, uid, PLAN, limit=10, newest_first=False)
    return {str(d["key"]): d["payload"] for d in docs if str(d["key"]) in Q.HABITS}


def free_text_of(body: dict) -> list[str]:
    """Every sentence in a plan request that a person typed (checked for safety before anything is stored)."""
    out = [str(r) for r in (body.get("reasons") or []) if isinstance(r, str)]
    for pair in body.get("if_then") or []:
        if isinstance(pair, dict):
            out += [str(pair.get("when") or ""), str(pair.get("then") or "")]
    if isinstance(body.get("goal_text"), str):
        out.append(body["goal_text"])
    return [t for t in out if t]


def build_plan(habit: str, body: dict, previous: dict | None, today: date) -> dict[str, Any]:
    """The plan a request describes, validated. Raises InputError. ``audit`` is kept from the previous plan unless the request carries a new screen."""
    if habit not in Q.HABITS:
        raise InputError("Choose tobacco, alcohol or porn")
    goal = body.get("goal")
    if goal not in Q.GOALS[habit]:
        raise InputError("Choose one of the goals for this habit")
    plan: dict[str, Any] = {"habit": habit, "goal": goal, "start": (previous or {}).get("start") or today.isoformat()}
    if habit == "tobacco":
        forms = body.get("forms") or []
        if not isinstance(forms, list) or not forms or any(f not in Q.FORMS["tobacco"] for f in forms):
            raise InputError("Say which kind of tobacco")
        plan["forms"] = sorted(set(forms))
    reasons = body.get("reasons") or []
    if not isinstance(reasons, list) or len(reasons) > MAX_REASONS:
        raise InputError(f"Keep up to {MAX_REASONS} reasons")
    plan["reasons"] = [_clean_text(r, "A reason") for r in reasons]
    pairs = body.get("if_then") or []
    if not isinstance(pairs, list) or len(pairs) > MAX_IF_THEN:
        raise InputError(f"Keep up to {MAX_IF_THEN} if-then plans")
    plan["if_then"] = [{"when": _clean_text(p.get("when") if isinstance(p, dict) else None, "The “if” part"),
                        "then": _clean_text(p.get("then") if isinstance(p, dict) else None, "The “then” part")} for p in pairs]
    if habit == "porn":
        text = body.get("goal_text")
        plan["goal_text"] = _clean_text(text, "Your goal") if text not in (None, "") else None
    price = body.get("daily_spend")
    plan["daily_spend"] = None if price in (None, "") else W.number(price, 0, MAX_MONEY, "What you spend in a day")
    if habit == "alcohol":
        week = body.get("units_week")
        plan["units_week"] = None if week in (None, "") else W.number(week, 0, MAX_UNITS_WEEK, "Units a week")
        if goal == "cut_down" and plan["units_week"] is None:
            raise InputError("Say how many units a week you are aiming for")
        audit = (previous or {}).get("audit")
        if isinstance(body.get("audit"), dict):
            try:
                audit = Q.audit_c(body["audit"].get("answers"), body["audit"].get("daily"))
            except ValueError as exc:
                raise InputError(str(exc))
            audit["at"] = today.isoformat()
        plan["audit"] = audit
        if goal == "quit" and (audit is None):
            raise InputError("Answer the three short questions first")
    if habit == "tobacco" and goal == "cut_down":
        cap = body.get("daily_limit")
        plan["daily_limit"] = None if cap in (None, "") else W.number(cap, 0, 200, "A daily limit")
    return plan


def save_plan(db: Any, uid: str, plan: dict[str, Any]) -> dict[str, Any]:
    doc_store.put(db, uid, PLAN, plan["habit"], plan)
    return plan


def delete_plan(db: Any, uid: str, habit: str) -> None:
    """Removes the plan and every log for the habit."""
    for d in doc_store.list_docs(db, uid, LOG, limit=400):
        if str(d["key"]).startswith(f"{habit}:"):
            doc_store.delete(db, uid, LOG, str(d["key"]))
    doc_store.delete(db, uid, PLAN, habit)


def delete_all(db: Any, uid: str) -> int:
    n = 0
    for kind in KINDS:
        for d in doc_store.list_docs(db, uid, kind, limit=500):
            n += 1 if doc_store.delete(db, uid, kind, str(d["key"])) else 0
    return n


# ---- logs ---------------------------------------------------------------------------------------------------------------------------------

def _month(day: date) -> str:
    return f"{day.year:04d}-{day.month:02d}"


def load_days(db: Any, uid: str, habit: str, months: int = 4, today: date | None = None) -> dict[date, dict[str, Any]]:
    """``{date: day}`` for the habit over the last few months (this one included)."""
    today = today or today_for(db, uid)
    keys, cursor = [], today.replace(day=1)
    for _ in range(max(1, months)):
        keys.append(f"{habit}:{_month(cursor)}")
        cursor = (cursor - timedelta(days=1)).replace(day=1)
    out: dict[date, dict[str, Any]] = {}
    for key, doc in doc_store.get_many(db, uid, LOG, keys).items():
        for d, v in (doc.get("days") or {}).items():
            try:
                out[date.fromisoformat(d)] = v
            except ValueError:
                continue
    return out


def _put_day(db: Any, uid: str, habit: str, day: date, change: dict[str, Any]) -> dict[str, Any]:
    key = f"{habit}:{_month(day)}"
    doc = doc_store.get(db, uid, LOG, key) or {"days": {}}
    days = doc.setdefault("days", {})
    cur = dict(days.get(day.isoformat()) or {})
    cur.update(change)
    days[day.isoformat()] = cur
    doc_store.put(db, uid, LOG, key, doc)
    return cur


def _day_ok(value: Any, today: date) -> date:
    day = today if value in (None, "") else W.parse_date(value)
    if day > today or (today - day).days > BACK_DAYS:
        raise InputError("Choose today or one of the last seven days")
    return day


def check_in(db: Any, uid: str, habit: str, status: Any, day: Any, count: Any, today: date) -> dict[str, Any]:
    """One tap: On track, Had an urge, or Slipped. The last tap for a day wins. ``count`` is optional (units for alcohol, a number for tobacco)."""
    if habit not in Q.HABITS:
        raise InputError("Choose tobacco, alcohol or porn")
    if status not in Q.STATUSES:
        raise InputError("Choose On track, Had an urge or Slipped")
    d = _day_ok(day, today)
    change: dict[str, Any] = {"s": status}
    n = W.number(count, 0, 500, "The count")
    if n is not None and habit != "porn":
        change["n"] = n
    plan = doc_store.get(db, uid, PLAN, habit)
    if plan and str(plan.get("start") or "9999") > d.isoformat():
        doc_store.put(db, uid, PLAN, habit, {**plan, "start": d.isoformat()})   # a check-in for an earlier day moves the start back to it
    return _put_day(db, uid, habit, d, change)


def log_urge(db: Any, uid: str, habit: str, intensity: Any, trigger: Any, helped: Any, today: date, hhmm: str | None) -> dict[str, Any]:
    """One urge: how strong (1 to 10), what set it off and what helped, from fixed lists. Never free text. A day with no check-in becomes "Had an urge"."""
    if habit not in Q.HABITS:
        raise InputError("Choose tobacco, alcohol or porn")
    level = W.number(intensity, 1, 10, "How strong", required=True)
    if trigger not in (None, "") and trigger not in Q.TRIGGER_IDS:
        raise InputError("Choose one of the triggers")
    if helped not in (None, "") and helped not in Q.HELPED_IDS:
        raise InputError("Choose one of the things that helped")
    key = f"{habit}:{_month(today)}"
    doc = doc_store.get(db, uid, LOG, key) or {"days": {}}
    cur = dict((doc.get("days") or {}).get(today.isoformat()) or {})
    urges = list(cur.get("u") or [])
    if len(urges) >= MAX_URGES_PER_DAY:
        raise InputError("That is a lot of urges for one day. Tomorrow starts fresh.")
    row: dict[str, Any] = {"i": int(level)}
    if trigger:
        row["t"] = trigger
    if helped:
        row["h"] = helped
    if hhmm:
        row["at"] = hhmm
    urges.append(row)
    change: dict[str, Any] = {"u": urges}
    if cur.get("s") in (None, "on_track"):
        change["s"] = "urge"
    return _put_day(db, uid, habit, today, change)


def note_before_slip(db: Any, uid: str, habit: str, day: Any, trigger: Any, today: date) -> dict[str, Any]:
    """What came just before a slip: one of the trigger words. Optional, one tap."""
    if trigger not in Q.TRIGGER_IDS:
        raise InputError("Choose one of the triggers")
    return _put_day(db, uid, habit, _day_ok(day, today), {"w": trigger})


# ---- progress (pure) ----------------------------------------------------------------------------------------------------------------------

def _counts(day: dict[str, Any]) -> bool:
    return day.get("s") in ("on_track", "urge")


def _run_lengths(days: dict[date, dict[str, Any]], start: date | None) -> list[tuple[date, int]]:
    """Runs of consecutive calendar days that were checked in as on track or an urge, as (last day, length). A slip or an unchecked day ends a run."""
    out: list[tuple[date, int]] = []
    run = 0
    prev: date | None = None
    for d in sorted(days):
        if start and d < start:
            continue
        if _counts(days[d]):
            run = run + 1 if prev is not None and (d - prev).days == 1 else 1
            prev = d
            out.append((d, run))
        else:
            run, prev = 0, None
    return out


def milestones(days: dict[date, dict[str, Any]], habit: str, start: date | None) -> list[dict[str, Any]]:
    """Each milestone the longest run has reached, with the day it was first reached. Reached stays reached."""
    runs = _run_lengths(days, start)
    out = []
    for m in Q.MILESTONE_DAYS:
        hit = next((d for d, n in runs if n >= m), None)
        if hit:
            out.append({"days": m, "word": Q.MILESTONE_WORD[m], "date": hit.isoformat(), "fact": Q.MILESTONE_FACT.get(habit, {}).get(m)})
    return out


def progress(plan: dict[str, Any], days: dict[date, dict[str, Any]], today: date) -> dict[str, Any]:
    """The numbers on the screen. Pure. ``days`` is the habit's log over a few months."""
    start = None
    try:
        start = date.fromisoformat(plan.get("start") or "")
    except ValueError:
        pass
    first = today.replace(day=1)
    elapsed = (today - max(first, start or first)).days + 1 if (start is None or start <= today) else 0
    this_month = {d: v for d, v in days.items() if d >= first and d <= today and (start is None or d >= start)}
    on_track = sum(1 for v in this_month.values() if _counts(v))
    slips = sum(1 for v in this_month.values() if v.get("s") == "slip")
    runs = _run_lengths(days, start)
    longest = max((n for _, n in runs), default=0)
    free_goal = plan.get("goal") in ("quit", "break")
    spend = plan.get("daily_spend")
    out: dict[str, Any] = {
        "month_on_track": on_track, "month_slips": slips, "month_elapsed": max(0, elapsed), "month_unchecked": max(0, elapsed) - len(this_month),
        "longest_run": longest, "milestones": milestones(days, plan["habit"], start),
        "money_saved": round(on_track * float(spend)) if free_goal and spend else None,
        "month_days": monthrange(today.year, today.month)[1],
        "ring": on_track / monthrange(today.year, today.month)[1],   # days on track out of the days in the month: it only ever fills, a slip takes nothing from it
        "today": (days.get(today) or {}).get("s"),
    }
    if plan["habit"] == "alcohol":
        week = [today - timedelta(days=i) for i in range(7)]
        logged = [(days.get(d) or {}).get("n") for d in week]
        known = [n for n in logged if isinstance(n, (int, float))]
        out["units_week"] = round(sum(known), 1) if known else None
        out["units_week_days_logged"] = len(known)
        out["units_goal"] = plan.get("units_week")
    return out


def timeline(plan: dict[str, Any], today: date) -> str | None:
    """The general nicotine withdrawal facts, said on the day they fit (tobacco, a stopping goal only). Fixed words, awaiting clinical review."""
    if plan.get("habit") != "tobacco" or plan.get("goal") != "quit":
        return None
    try:
        day = (today - date.fromisoformat(plan.get("start") or "")).days
    except ValueError:
        return None
    for last, line in Q.TOBACCO_TIMELINE:
        if day <= last:
            return line
    return None


def calendar(days: dict[date, dict[str, Any]], today: date) -> list[dict[str, Any]]:
    """This month, day by day: the state is the person's own check-in or None (a gap). A slip is a small mark, never a reset."""
    first = today.replace(day=1)
    return [{"date": (first + timedelta(days=i)).isoformat(), "state": (days.get(first + timedelta(days=i)) or {}).get("s")}
            for i in range((today - first).days + 1)]


def risk_window(days: dict[date, dict[str, Any]]) -> dict[str, Any] | None:
    """"Your urges have most often come on weekday evenings after 9." Said only after enough urges on enough days, with a clear share of them in one
    window of the week; otherwise None (not enough to say). Windows: weekday or weekend, and morning, afternoon, evening or night."""
    counts: dict[tuple[bool, str], int] = {}
    urge_days: set[date] = set()
    total = 0
    for d, v in days.items():
        for u in v.get("u") or []:
            at = str(u.get("at") or "")
            if not re.match(r"^\d{2}:\d{2}$", at):
                continue
            h = int(at[:2])
            part = "morning" if 5 <= h < 12 else "afternoon" if 12 <= h < 17 else "evening" if 17 <= h < 22 else "night"
            key = (d.weekday() >= 5, part)
            counts[key] = counts.get(key, 0) + 1
            urge_days.add(d)
            total += 1
    if total < WINDOW_MIN_URGES or len(urge_days) < WINDOW_MIN_DAYS:
        return None
    (weekend, part), n = max(counts.items(), key=lambda kv: kv[1])
    if n / total < WINDOW_SHARE:
        return None
    return {"text": f"Your urges have most often come on {'weekend' if weekend else 'weekday'} {part}s.", "urges": total}


def hard_week(db: Any, uid: str, today: date) -> bool:
    """A slip on 2 of the last 7 days, or an urge of 8 or more on 3 of them. Said only to the person's own inbox as "support only" for a week."""
    if not allowed(db, uid):
        return False
    slips, strong = set(), set()
    for habit in load_plans(db, uid):
        for d, v in load_days(db, uid, habit, 2, today).items():
            if 0 <= (today - d).days < 7:
                if v.get("s") == "slip":
                    slips.add(d)
                if any(int(u.get("i", 0)) >= HARD_URGE_AT for u in v.get("u") or []):
                    strong.add(d)
    return len(slips) >= HARD_SLIP_DAYS or len(strong) >= HARD_URGE_DAYS


def daily_series(db: Any, uid: str, today: date, days: int = 90) -> dict[str, dict[date, float | None]]:
    """For the association engine: ``craving`` (urges that day, 0 on a day checked in without one) and ``alcohol_units``. A day with no check-in is absent
    from the series (missing is never zero). Empty without a current yes."""
    if not allowed(db, uid):
        return {}
    craving: dict[date, float | None] = {}
    units: dict[date, float | None] = {}
    plans = load_plans(db, uid)
    for habit in plans:
        for d, v in load_days(db, uid, habit, days // 30 + 1, today).items():
            if (today - d).days > days or v.get("s") is None:
                continue
            craving[d] = float(craving.get(d) or 0) + len(v.get("u") or [])
            if habit == "alcohol" and isinstance(v.get("n"), (int, float)):
                units[d] = float(v["n"])
    return {k: s for k, s in (("craving", craving), ("alcohol_units", units)) if s}


# ---- the inspector's view -----------------------------------------------------------------------------------------------------------------

def inspector_view(db: Any, uid: str, today: date) -> list[dict[str, Any]]:
    """What the daily inspector may read: per plan, the milestones reached in the last two days and how long since the last check-in. Counts only."""
    if not allowed(db, uid):
        return []
    out = []
    for habit, plan in load_plans(db, uid).items():
        days = load_days(db, uid, habit, 4, today)
        checked = [d for d in days if days[d].get("s")]
        try:
            start = date.fromisoformat(plan.get("start") or "")
        except ValueError:
            start = None
        out.append({"habit": habit, "goal": plan.get("goal"), "started_days": (today - start).days if start else 0,
                    "quiet_days": (today - max(checked)).days if checked else None,
                    "new_milestones": [m for m in milestones(days, habit, start) if 0 <= (today - date.fromisoformat(m["date"])).days <= 1]})
    return out
