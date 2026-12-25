"""GET /me/why: "Why do I feel like this today?" answered from the person's own logs (why_today.py). Also what the chat answers that question with.

Deterministic and $0: nothing is sent to a model and nothing is stored. Today's and yesterday's symptom logs are triaged by the safety engine first;
if it finds anything, its own fixed wording is the whole answer. A part that cannot be read is a gap.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Literal

from fastapi import APIRouter, Header
from starlette.concurrency import run_in_threadpool

import association_loader
import chat_cache
import cycle_api
import doc_store
import locale_support
import prediction_api
import prediction_ledger
import wellness_common as W
import why_today
from health_logs import DOMAINS, list_domain
from parallel import together
from safety_engine import STATES, assess_safety, clarification_response, emergency_response, urgent_fallback_response

WINDOW_DAYS = 90
SEVERE = 8   # a logged severity of 8 or more out of 10 is triaged as "severe"
_SERIES = {"sleep_hours", "mood", "activity_minutes", "caffeine_drinks", "screen_hours"}
_TIRED = ("tired", "fatigue", "exhaust", "low energy", "no energy")


def _quiet(job: Callable[[], Any], fallback: Any) -> Any:
    """One part that cannot be read is left out; it never blanks the whole answer."""
    try:
        return job()
    except Exception as error:  # noqa: BLE001
        from logging_util import logger
        logger.warning(component="WHY", operation="load", error=error, fallback_action="part_left_out")
        return fallback


def _moment(entry: dict, off: int) -> tuple[date | None, int | None]:
    """The person's local day of a log, and the minutes into that day when the log has a time."""
    raw = str(entry.get("date") or "")
    day = W.local_date_of(raw, off)
    if not day:
        return None, None
    minutes = None
    if len(raw) > 10:
        try:
            moment = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            local = W.local_now(moment, off)
            minutes = local.hour * 60 + local.minute
        except ValueError:
            pass
    try:
        return date.fromisoformat(day[:10]), minutes
    except ValueError:
        return None, None


def _water(entries: list[dict], off: int, now_minutes: int) -> tuple[dict[date, float], dict[date, float]]:
    """Per day with water logged: the whole day, and how much of it was in by this time of day. A log with no time counts for the whole day only."""
    total: dict[date, float] = {}
    by_now: dict[date, float] = {}
    for e in entries:
        day, minutes = _moment(e, off)
        try:
            volume = float(e.get("volume"))
        except (TypeError, ValueError):
            continue
        if day is None:
            continue
        total[day] = total.get(day, 0.0) + volume
        if minutes is not None:
            by_now[day] = by_now.get(day, 0.0) + (volume if minutes <= now_minutes else 0.0)
    return total, by_now


def _cycle(db: Any, uid: str, logs: why_today.Logs) -> None:
    """Fills the cycle part, only for someone whose Bubbles shows the cycle, has not asked to leave periods alone and does not keep cycle data apart."""
    experience = doc_store.get(db, uid, "experience", "main") or {}
    cycle = experience.get("cycle") or {}
    if cycle.get("visible") is False or "periods" in ((experience.get("companion") or {}).get("avoid_topics") or []):
        return
    context = cycle_api._context(db, uid, logs.today)
    state = context["state"]
    if context["settings"]["privacy"].get("local_only") or state["mode"] not in ("track", "conceive"):
        return
    logs.starts = list(state["starts"])
    logs.next_period = (state.get("next_period") or {}).get("date")
    logs.cycle_length = state.get("predicted_length") if logs.next_period else None
    logs.cycle_missing = not logs.starts and bool(cycle.get("tracks_periods"))


def _records(db: Any, uid: str) -> dict[tuple[str, str], tuple[int, int]]:
    ledger = doc_store.get(db, uid, prediction_api.KIND, prediction_api.KEY) or {}
    out = {}
    for x, y, *_ in prediction_ledger.LINKS:
        trust = prediction_ledger.trust(ledger, x, y)
        if trust["status"] == "earned":
            out[(x, y)] = (trust["right"], trust["of"])
    return out


def _load(db: Any, uid: str, now: datetime, off: int) -> tuple[why_today.Logs, list[dict]]:
    """The logs and the symptom entries (for triage)."""
    import inspector
    import inspector_loop
    local = W.local_now(now, off)
    logs = why_today.Logs(today=local.date(), hour=local.hour)

    def entries(slug: str) -> Callable[[], list[dict]]:
        return lambda: _quiet(lambda: list_domain(db, slug, DOMAINS[slug], uid, WINDOW_DAYS)["entries"], [])

    series, water, symptoms, _, records, blocked, hold = together(
        lambda: _quiet(lambda: association_loader.load_some(db, uid, _SERIES, WINDOW_DAYS, off)[0], {}),
        entries("hydration"),
        entries("symptoms"),
        lambda: _quiet(lambda: _cycle(db, uid, logs), None),
        lambda: _quiet(lambda: _records(db, uid), {}),
        lambda: inspector_loop.blocked(db, uid),                       # unreadable counts as a fluid plan
        lambda: _quiet(lambda: inspector.support_hold(db, uid, logs.today), True),
    )
    logs.series = dict(series)
    total, logs.water_by_now = _water(water, off, local.hour * 60 + local.minute)
    if total:
        logs.series["hydration_ml"] = total
    for e in symptoms:
        day, _minutes = _moment(e, off)
        name = str(e.get("symptom") or "").lower()
        if day is None:
            continue
        if "headache" in name or "migraine" in name:
            logs.headache.add(day)
        if any(word in name for word in _TIRED):
            logs.tired.add(day)
    logs.record, logs.hold, logs.fluid_restricted = records, hold, "fluid_restricted" in blocked
    return logs, symptoms


def _triage(symptoms: list[dict], today: date, off: int, country: Any) -> dict[str, str] | None:
    """The safety engine's own answer for the worst of today's and yesterday's symptom logs, or None when it finds nothing."""
    worst = None
    for e in symptoms:
        day, _minutes = _moment(e, off)
        if day is None or day < today - timedelta(days=1):
            continue
        try:
            severe = float(e.get("severity") or 0) >= SEVERE
        except (TypeError, ValueError):
            severe = False
        found = assess_safety(f"{'severe ' if severe else ''}{e.get('symptom') or ''}. {e.get('notes') or ''}")
        if found.state != "NO_REDFLAG" and (worst is None or STATES.index(found.state) > STATES.index(worst.state)):
            worst = found
    if worst is None:
        return None
    if worst.state == "EMERGENCY":
        text = emergency_response(worst, country)
    elif worst.state == "URGENT":
        text = urgent_fallback_response(worst)
    else:
        text = clarification_response(worst, country)
    return {"level": worst.level, "text": text}


def _urgent_line(feeling: str | None, country: Any) -> str:
    if feeling == "low":
        return "If you do not feel safe, reach someone right now. " + locale_support.crisis_lines(country)
    return f"Sudden or severe? Do not wait for an app. Call {locale_support.emergency_number(country)}."


def answer(db: Any, uid: str, feeling: str | None = None, *, now: datetime | None = None) -> dict[str, Any]:
    off = W.request_tz() or 0
    logs, symptoms = _load(db, uid, now or datetime.now(timezone.utc), off)
    country = _quiet(lambda: chat_cache.identity(db, uid).get("country"), None)
    out = why_today.build(logs, feeling)
    safety = _triage(symptoms, logs.today, off, country)
    if safety:
        out.update(state="safety", safety=safety, headline="Look after this first.", changed=[], before=[], gaps=[], step=None, care=None)
    out["urgent"] = _urgent_line((out["feeling"] or {}).get("key"), country)
    return {"status": "success", **out}


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    @router.get("/me/why")
    async def why(feeling: Literal["headache", "sleep", "low", "tired"] | None = None, authorization: str | None = Header(default=None)):
        uid = str((await run_in_threadpool(get_user, authorization)).id)
        return await run_in_threadpool(answer, db, uid, feeling)

    return router
