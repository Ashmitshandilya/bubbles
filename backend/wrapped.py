"""Bubbles Wrapped: a person's year with Bubbles, as a few honest cards (GET /me/wrapped).

Computed on request from the stores that already exist and cached for a day per person. Nothing is written, nothing is sent to a model, and the
person's words are never read: only dates, counts and the numbers they logged themselves.

Rules this module keeps (plan Phase W, tested in tests/test_wrapped.py and the eval in tests/test_wrapped_eval.py):

* A card shows only when its data is real and enough. Thin data leaves the card out; it is never filled with a guess, and a read that cannot be
  complete (a failed table, a capped read) makes the whole page "unavailable" rather than showing a number that is too small.
* Never in Wrapped: weight, calories, BMI or body changes, mood lows, Quit, Orbit, Safe Harbor, safety pauses, symptoms, medicines, any comparison with
  other people. Those tables are never read here. Only four kinds of log feed the counts (sleep, mood, water, movement), and a chat counts only as
  a day and a number of talks (Orbit talks are left out).
* After a hard moment (the same hold the daily inspector keeps) the page waits instead of celebrating.
* The wording is fixed here, not in the app, so it is tested in one place and the Android app can reuse it.

Open from 15 December to 31 January (then hidden until next December); the year shown is the one that just ended or is ending.
"""
from __future__ import annotations

import os
import re
import statistics
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from fastapi import APIRouter, Header
from starlette.concurrency import run_in_threadpool

import doc_store
import inspector
import prediction_ledger as pl
import ttl_cache
import wellness_common as W
from db_access import is_permission_denied
from health_logs import DOMAINS, ROW_LIMIT, _compat_entry, _compat_events

# --- when it is open ------------------------------------------------------------------------------------------------------------------

OPENS = (12, 15)   # month, day
CLOSES = (1, 31)

MONTHS = ("", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")

# --- how much is enough ---------------------------------------------------------------------------------------------------------------

MIN_DAYS = 14          # days with Bubbles before any of it shows
MIN_LOG_DAYS = 10      # logging days before "days you logged" shows
MIN_RUN = 3            # a stretch shorter than this is not worth a line
MIN_MONTH_DAYS = 7     # logging days in the most active month
MIN_THING = 10         # entries of one kind before it can be "what you logged most"
MIN_NIGHTS = 10        # nights logged in a month before its median means anything
MIN_BEDTIMES = 20
MIN_WORKOUTS = 5
MIN_TALKS = 3
MIN_CYCLES = 3
MIN_GAPS = 3
LATE_JOINER = (10, 1)   # an account made on or after 1 October of the year shows "your first N weeks"
MIN_WEEKS = 2

# The four kinds of log that feed the counts. Food, weight, vitals, symptoms, medicines and everything else are not read at all.
KINDS = ("sleep", "mood", "hydration", "activity")
KIND_LABEL = {"sleep": "Sleep", "hydration": "Water", "activity": "Movement", "mood": "Mood check-ins"}
KIND_LEAD = {"sleep": "Sleep was", "hydration": "Water was", "activity": "Movement was", "mood": "Mood check-ins were"}
# Cycle cards only for these modes: a count of cycles can sting when someone is pregnant, trying, postpartum or in perimenopause.
CYCLE_MODES = ("track", "birth_control")

# table, date column, the columns read (only what a count needs; notes and free text are never selected)
SPEC: dict[str, tuple[str, str, str]] = {
    "sleep": ("sleep_logs", "sleep_date", "sleep_date,duration_minutes"),
    "mood": ("mood_logs", "logged_at", "logged_at"),
    "hydration": ("hydration_logs", "logged_at", "logged_at"),
    "activity": ("activity_logs", "activity_date", "activity_date,duration_minutes"),
}
PAGE = 1000
MAX_PAGES = 15

CACHE = ttl_cache.TTLCache("wrapped", ttl_s=24 * 3600, max_entries=5000)
# Keyed by the person. Dropped when they log, edit or remove a tracker entry (health_logs calls forget), and it expires after a day.


def forget(uid: str) -> None:
    CACHE.invalidate(str(uid))


class Unavailable(Exception):
    """A part of the year could not be read completely. Nothing is shown rather than a number that is too small."""


# --- the window ------------------------------------------------------------------------------------------------------------------------

def window(today: date, *, force: bool = False) -> dict[str, Any]:
    """{"open": bool, "year": int, "opens_on": iso}. Open 15 December to 31 January; the year is the one that is ending or just ended."""
    if force:   # dev preview only (BUBBLES_WRAPPED_OPEN=1): always open, for the year in progress or just ended
        year = today.year if today.month >= 7 else today.year - 1
        return {"open": True, "year": year, "opens_on": date(year, *OPENS).isoformat()}
    if today.month == 12 and today.day >= OPENS[1]:
        return {"open": True, "year": today.year, "opens_on": date(today.year, *OPENS).isoformat()}
    if today.month == 1:
        return {"open": True, "year": today.year - 1, "opens_on": date(today.year - 1, *OPENS).isoformat()}
    return {"open": False, "year": today.year, "opens_on": date(today.year, *OPENS).isoformat()}


def forced() -> bool:
    return os.environ.get("BUBBLES_WRAPPED_OPEN") == "1"


# --- what was read -----------------------------------------------------------------------------------------------------------------------

@dataclass
class YearData:
    """Everything Wrapped counts, already in the person's own calendar days. Built by load(); the evals build it directly."""
    year: int
    today: date
    joined: date | None = None
    entries: dict[str, list[date]] = field(default_factory=lambda: {k: [] for k in KINDS})   # one date per logged entry, per kind
    nights: dict[date, float] = field(default_factory=dict)                                    # sleep hours of the longest entry of each date
    workout_minutes: list[float] = field(default_factory=list)
    bedtimes: list[str] = field(default_factory=list)                                          # "HH:MM", from sleep details
    chat_days: set[date] = field(default_factory=set)
    talks: int = 0
    cycle_on: bool = False
    period_starts: list[date] = field(default_factory=list)
    links: list[str] = field(default_factory=list)


# --- small formatting helpers --------------------------------------------------------------------------------------------------------

def _day(d: date) -> str:
    return f"{d.day} {MONTHS[d.month]}"


def hm(minutes: float) -> str:
    """"7 h 24 min", "41 h", "35 min"."""
    total = round(minutes)
    h, m = divmod(total, 60)
    if h and m:
        return f"{h} h {m} min"
    return f"{h} h" if h else f"{m} min"


def clock(minutes_since_6pm: float) -> str:
    """"11:10 pm" from minutes counted from 18:00 (so a midnight bedtime does not split in two)."""
    total = round((minutes_since_6pm + 18 * 60) % 1440 / 5) * 5 % 1440
    h, m = divmod(total, 60)
    return f"{(h % 12) or 12}:{m:02d} {'am' if h < 12 else 'pm'}"


def _stat(label: str, *, number: int | None = None, unit: str | None = None, text: str | None = None) -> dict[str, Any]:
    return {"label": label, "number": number, "unit": unit, "text": text}


def _card(cid: str, kicker: str, lead: dict[str, Any], line: str, *, stats: list[dict[str, Any]] | None = None, items: list[str] | None = None,
          note: str | None = None) -> dict[str, Any]:
    return {"id": cid, "kicker": kicker, "lead": lead, "line": line, "stats": stats or [], "items": items or [], "note": note}


def _runs(days: set[date]) -> tuple[int, date | None]:
    """The longest stretch of days in a row (and the day it ended); the first one wins a tie."""
    best, best_end, run, prev = 0, None, 0, None
    for d in sorted(days):
        run = run + 1 if prev is not None and (d - prev).days == 1 else 1
        if run > best:
            best, best_end = run, d
        prev = d
    return best, best_end


def _quartiles(values: list[float]) -> tuple[float, float]:
    q = statistics.quantiles(values, n=4, method="inclusive")
    return q[0], q[2]


def _bedtime_minutes(raw: str) -> int | None:
    m = re.fullmatch(r"([01]?\d|2[0-3]):([0-5]\d)", str(raw or "").strip())
    return None if not m else (int(m.group(1)) * 60 + int(m.group(2)) - 18 * 60) % 1440


# --- the cards -------------------------------------------------------------------------------------------------------------------------

def build(data: YearData) -> dict[str, Any]:
    """The cards for one person's year (a dict with "state": "ready" or "thin"). Pure: the same data always gives the same page."""
    log_days = {d for kind in KINDS for d in data.entries[kind]}
    days = log_days | data.chat_days
    base: dict[str, Any] = {"year": data.year, "kind": "year", "weeks": None, "title": f"Your {data.year} with Bubbles", "cards": [], "share": {}}
    if len(days) < MIN_DAYS:
        return {**base, "state": "thin"}
    first, last = min(days), max(days)

    start = data.joined or first
    if start.year == data.year and (start.month, start.day) >= LATE_JOINER:
        weeks = (min(data.today, date(data.year, 12, 31)) - first).days // 7
        if weeks < MIN_WEEKS:
            return {**base, "state": "thin"}
        base.update(kind="first_weeks", weeks=weeks, title=f"Your first {weeks} weeks with Bubbles")
    cards: list[dict[str, Any]] = []
    share: dict[str, Any] = {"days_with_bubbles": len(days)}

    stats = [_stat("Talks", number=data.talks, unit="talks")] if data.talks >= MIN_TALKS else []
    since = "since" if base["kind"] == "first_weeks" else "from"
    cards.append(_card("days", "Days with Bubbles", _stat("Days with Bubbles", number=len(days), unit="days"),
                       f"You were here on {len(days)} days, {since} {_day(first)}" + (f" to {_day(last)}." if since == "from" else "."), stats=stats))

    if len(log_days) >= MIN_LOG_DAYS:
        share["logging_days"] = len(log_days)
        run, end = _runs(log_days)
        stats = [_stat("Longest stretch", number=run, unit="days in a row")] if run >= MIN_RUN and end else []
        cards.append(_card("logging", "Days you logged", _stat("Days you logged", number=len(log_days), unit="days"),
                           "These are the days you logged sleep, water, movement or how you felt.", stats=stats))
        if stats:
            share["longest_run"] = run
        per_month = Counter(d.month for d in log_days)
        month, count = min(per_month.items(), key=lambda kv: (-kv[1], kv[0]))
        if len(per_month) >= 2 and count >= MIN_MONTH_DAYS:
            share["active_month"] = MONTHS[month]
            cards.append(_card("month", "Your most active month", _stat("Your most active month", text=MONTHS[month]),
                               f"You logged on {count} days in {MONTHS[month]}."))

    things = sorted(((k, len(v)) for k, v in data.entries.items() if len(v) >= MIN_THING), key=lambda kv: (-kv[1], KINDS.index(kv[0])))[:3]
    if len(things) >= 2:
        top = things[0][0]
        cards.append(_card("things", "What you logged most", _stat(KIND_LABEL[top], number=things[0][1], unit="logs"),
                           f"{KIND_LEAD[top]} what you came back to most.",
                           stats=[_stat(KIND_LABEL[k], number=n, unit="logs") for k, n in things[1:]]))

    sleep = _sleep_card(data)
    if sleep:
        cards.append(sleep)

    if len(data.workout_minutes) >= MIN_WORKOUTS:
        total = sum(data.workout_minutes)
        cards.append(_card("movement", "Moving", _stat("Workouts logged", number=len(data.workout_minutes), unit="workouts"),
                           f"You logged {len(data.workout_minutes)} workouts, about {hm(total)} of moving in all."))

    if data.links:
        cards.append(_card("links", "What held up for you", _stat("What held up for you"),
                           "These come from your own days. They are patterns in your logs, not causes.", items=list(data.links[:2])))

    cycle = _cycle_card(data)
    if cycle:
        cards.append(cycle)

    return {**base, "state": "ready", "cards": cards, "share": share}


def _sleep_card(data: YearData) -> dict[str, Any] | None:
    by_month: dict[int, list[float]] = {}
    for d, h in data.nights.items():
        by_month.setdefault(d.month, []).append(h)
    months = {m: statistics.median(v) for m, v in by_month.items() if len(v) >= MIN_NIGHTS}
    best = min(months.items(), key=lambda kv: (-kv[1], kv[0])) if len(months) >= 2 else None
    times = [m for m in (_bedtime_minutes(b) for b in data.bedtimes) if m is not None]
    usual = None
    if len(times) >= MIN_BEDTIMES:
        low, high = _quartiles(times)
        a, b = clock(low), clock(high)
        usual = f"around {a}" if a == b else f"{a} to {b}"
    if not best and not usual:
        return None
    lead_stat = _stat("Your longest-sleeping month", text=MONTHS[best[0]]) if best else _stat("Your usual bedtime", text=usual)
    line = f"In {MONTHS[best[0]]} you slept a median of {hm(best[1] * 60)} a night." if best else f"Your usual bedtime was {usual}."
    stats = [_stat("Your usual bedtime", text=usual)] if best and usual else []
    note = " ".join(x for x in ("Median means the middle night." if best else "", "Usual bedtime is the middle half of the nights you logged a time." if usual else "") if x)
    return _card("sleep", "Your sleep", lead_stat, line, stats=stats, note=note)


def _cycle_card(data: YearData) -> dict[str, Any] | None:
    if not data.cycle_on:
        return None
    starts = sorted({d for d in data.period_starts if d.year == data.year})
    if len(starts) < MIN_CYCLES:
        return None
    gaps = [(b - a).days for a, b in zip(starts, starts[1:]) if 15 <= (b - a).days <= 90]
    stats = []
    if len(gaps) >= MIN_GAPS:
        low, high = _quartiles([float(g) for g in gaps])
        a, b = round(low), round(high)
        stats = [_stat("Your usual length", text=f"{a} days" if a == b else f"{a} to {b} days")]
    return _card("cycle", "Your cycles", _stat("Cycles logged", number=len(starts), unit="cycles"),
                 "These are the cycles you logged. Every body keeps its own pace.", stats=stats)


# --- reading the stores ------------------------------------------------------------------------------------------------------------------

def _paged(make: Callable[[], Any]) -> list[dict]:
    rows: list[dict] = []
    for page_no in range(MAX_PAGES):
        page = make().range(page_no * PAGE, page_no * PAGE + PAGE - 1).execute().data or []
        rows += [r for r in page if isinstance(r, dict)]
        if len(page) < PAGE:
            return rows
    raise Unavailable("capped")   # more rows than the cap: a count would be too small


def _bounds(year: int) -> tuple[str, str]:
    """UTC bounds one day wider than the year on each side, so the person's own midnight never cuts a day off."""
    return (date(year, 1, 1) - timedelta(days=1)).isoformat(), (date(year + 1, 1, 1) + timedelta(days=1)).isoformat()


def _in_year(iso: Any, off: int, year: int) -> date | None:
    local = W.local_date_of(iso, off)
    try:
        d = date.fromisoformat(str(local)[:10])
    except ValueError:
        return None
    return d if d.year == year else None


def _read_kind(db: Any, uid: str, kind: str, year: int, off: int) -> list[tuple[date, float | None]]:
    """(local date, minutes or None) for every entry of one kind in the year, from the tracker table and the compatibility store."""
    table, col, cols = SPEC[kind]
    lo, hi = _bounds(year)
    out: list[tuple[date, float | None]] = []
    denied = False
    try:
        rows = _paged(lambda: db.table(table).select(cols).eq("user_id", uid).gte(col, lo).lt(col, hi).order(col))
        for r in rows:
            d = _in_year(r.get(col), off, year)
            if d:
                out.append((d, r.get("duration_minutes")))
    except Exception as exc:  # noqa: BLE001
        if not is_permission_denied(exc):
            raise
        denied = True
    domain = DOMAINS[kind]
    try:
        events = _compat_events(db, uid, kind, primary_ok=not denied)
    except Exception as exc:  # noqa: BLE001
        if not is_permission_denied(exc) or denied:
            raise
        events = []
    if len(events) >= ROW_LIMIT:
        raise Unavailable("compat capped")   # the compatibility read keeps only the newest rows
    for ev in events:
        entry = _compat_entry(domain, ev)
        d = _in_year(entry.get("date"), off, year) if entry else None
        if d:
            minutes = entry.get("duration")
            out.append((d, minutes * 60 if kind == "sleep" and isinstance(minutes, (int, float)) else minutes))
    return out


def _read_chats(db: Any, uid: str, year: int, off: int) -> tuple[set[date], int]:
    """The days the person wrote to Bubbles and how many talks that was. Only a date and a conversation id are read, never a word. Orbit talks are left out."""
    lo, hi = _bounds(year)
    rows = _paged(lambda: db.table("chat_messages").select("conversation_id,created_at").eq("user_id", uid).eq("role", "user")
                  .gte("created_at", lo).lt("created_at", hi).order("created_at"))
    seen = [(str(r.get("conversation_id")), _in_year(r.get("created_at"), off, year)) for r in rows]
    ids = list(dict.fromkeys(c for c, d in seen if d))
    orbit: set[str] = set()
    for i in range(0, len(ids), 100):
        modes = doc_store.get_many(db, uid, "conversation_mode", ids[i:i + 100])
        orbit |= {k for k, v in modes.items() if (v or {}).get("mode") == "orbit"}
    kept = [(c, d) for c, d in seen if d and c not in orbit]
    return {d for _, d in kept}, len({c for c, _ in kept})


def _safe_link_lines(ledger: dict[str, Any]) -> list[str]:
    """Up to two earned links in the ledger's own wording, best record first. A sentence about a low day or a lower mood is skipped: Wrapped never
    brings up a low."""
    ranked = []
    for x, y, *_ in pl.LINKS:
        t = pl.trust(ledger, x, y)
        if t["status"] == "earned":
            ranked.append((-(t["right"] / t["of"]), -t["of"], x, y))
    out: list[str] = []
    for _rate, _of, x, y in sorted(ranked):
        entries = sorted((e for e in ledger.get("entries", []) if e.get("link") == [x, y]), key=lambda e: str(e.get("made_on")), reverse=True)
        for e in entries:
            sentence = pl.line(ledger, e)
            if sentence and not re.search(r"a low day|mood lower|lower mood|low mood", sentence):
                out.append(sentence)
                break
        if len(out) == 2:
            break
    return out


def _parse_day(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def load(db: Any, uid: str, year: int, today: date, off: int, joined: date | None) -> YearData:
    """Reads one person's year. Raises Unavailable when any part cannot be read completely."""
    from parallel import together
    import sleep_engine as S

    def kind_job(kind: str):
        return lambda: _read_kind(db, uid, kind, year, off)

    try:
        parts = together(*[kind_job(k) for k in KINDS], lambda: _read_chats(db, uid, year, off),
                         lambda: doc_store.get(db, uid, "experience", "main") or {},
                         lambda: doc_store.get(db, uid, "prediction_ledger", "main") or {},
                         lambda: S.load_details(db, uid, limit=doc_store.LIST_LIMIT))
    except Unavailable:
        raise
    except Exception as exc:  # noqa: BLE001 - one unreadable part makes every count suspect
        raise Unavailable(type(exc).__name__) from exc
    *kinds, (chat_days, talks), experience, ledger, details = parts
    data = YearData(year=year, today=today, joined=joined, chat_days=chat_days, talks=talks)
    for kind, rows in zip(KINDS, kinds):
        data.entries[kind] = [d for d, _ in rows]
    longest: dict[date, float] = {}
    for d, minutes in kinds[KINDS.index("sleep")]:
        if isinstance(minutes, (int, float)) and 0 < minutes <= 24 * 60:
            longest[d] = max(longest.get(d, 0.0), minutes / 60)
    data.nights = longest
    data.workout_minutes = [float(m) for _, m in kinds[KINDS.index("activity")] if isinstance(m, (int, float)) and 0 < m <= 24 * 60]
    data.bedtimes = [str(p.get("bedtime")) for k, p in details.items() if (d := _parse_day(k)) and d.year == year and isinstance(p, dict) and p.get("bedtime")]
    cycle = experience.get("cycle") if isinstance(experience.get("cycle"), dict) else {}
    data.cycle_on = cycle.get("visible") is True and cycle.get("mode") in CYCLE_MODES
    if data.cycle_on:
        data.period_starts = _read_period_starts(db, uid, year, off)
    data.links = _safe_link_lines(ledger)
    return data


def _read_period_starts(db: Any, uid: str, year: int, off: int) -> list[date]:
    from health_logs import list_domain
    entries = list_domain(db, "cycle", DOMAINS["cycle"], uid, 400)["entries"]
    days = {_in_year(e.get("date"), off, year) for e in entries if e.get("phase") == "period"}
    return sorted(d for d in days if d)


# --- one person --------------------------------------------------------------------------------------------------------------------------

def _joined(user: Any) -> date | None:
    raw = getattr(user, "created_at", None)
    if isinstance(raw, datetime):
        return raw.date()
    return _parse_day(raw) if raw else None


def page(db: Any, uid: str, *, now: datetime | None = None, tz: int | None = None, joined: date | None = None) -> dict[str, Any]:
    """What GET /me/wrapped returns. A calm state for every case: closed, held, unavailable, thin, ready."""
    now = now or datetime.now(timezone.utc)
    off = W.tz_offset(tz if tz is not None else 0)
    today = W.local_now(now, off).date()
    win = window(today, force=forced())
    if not win["open"]:
        return {"status": "success", "state": "closed", "year": win["year"], "opens_on": win["opens_on"], "cards": [], "share": {}}
    try:
        if inspector.support_hold(db, uid, today):
            return {"status": "success", "state": "hold", "year": win["year"], "cards": [], "share": {}}
    except Exception:  # noqa: BLE001 - if the hold cannot be checked, wait: a celebration after a hard week would be worse than a wait
        return {"status": "success", "state": "hold", "year": win["year"], "cards": [], "share": {}}

    def compute() -> dict[str, Any]:
        return build(load(db, uid, win["year"], today, off, joined))

    try:
        built = CACHE.get_or_compute(str(uid), compute)
        if built.get("year") != win["year"]:   # a page cached before the year turned
            CACHE.invalidate(str(uid))
            built = compute()
    except Unavailable:
        return {"status": "success", "state": "unavailable", "year": win["year"], "cards": [], "share": {}}
    return {"status": "success", **built}


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    @router.get("/me/wrapped")
    async def wrapped(authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        return await run_in_threadpool(lambda: page(db, str(user.id), tz=W.request_tz(), joined=_joined(user)))

    return router
