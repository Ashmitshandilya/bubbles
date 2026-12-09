"""Calm tools: what the person did on /calm, kept as their own log, and the one evening line Today shows.

  POST /calm/sessions   {"id", "kind", "minutes", "mood_before"?, "mood_after"?}: one finished session (a breathing round, a wind-down, a sound)
  GET  /calm/overview   the last weeks as plain counts, how people rated themselves before and after, and the bedtime Bubbles knows

A session is a signed ``calm_session`` document (kind, minutes, an optional 1 to 5 mood before and after, and the evening it belongs to): no words, so
"delete all my data" removes it with the rest and the export carries it. The mood ratings stay on the session; they are never copied into the mood log,
because that would put the calm tool's own effect into the series the association engine compares it with.

``night`` is the evening a session counts for: a session from 17:00 to 03:59 local time belongs to that evening (one after midnight to the evening
before), a daytime one to none. The association engine reads the minutes per night (``association_loader``) and decides, under the same
false-discovery gate as every other link, whether Bubbles may ever say something about calm time and sleep. Nothing here claims it helps.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import doc_store
import mind_checkins as Mind
import sleep_engine as S
import wellness_common as W

KIND = "calm_session"
BREATHING = ("paced", "box", "sigh")
SOUNDS = ("brown", "pink", "rain", "sea", "drone")
KINDS = BREATHING + ("winddown",) + SOUNDS
MIN_MINUTES, MAX_MINUTES = 0.5, 240.0
EVENING_FROM, EVENING_TO = 17, 4          # local hours: from 17:00 to 03:59 a session counts for an evening
LOW_MOOD = 1                               # the lowest of the five taps; said back with the same support note as the mood log
KEEP = 400
OFFER_BEFORE_MIN, OFFER_AFTER_MIN = 60, 180   # Today offers the wind-down from an hour before it is due until three hours after bedtime
KNOWN_BASIS = ("your chosen bedtime", "your usual bedtime")
ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


class Session(BaseModel):
    id: str = Field(min_length=8, max_length=64)
    kind: str = Field(max_length=20)
    minutes: float = Field(ge=MIN_MINUTES, le=MAX_MINUTES)
    mood_before: int | None = Field(default=None, ge=1, le=5)
    mood_after: int | None = Field(default=None, ge=1, le=5)


def night_of(local: datetime) -> date | None:
    """The evening a session at this local time counts for, or None for a daytime session."""
    if local.hour >= EVENING_FROM:
        return local.date()
    if local.hour < EVENING_TO:
        return local.date() - timedelta(days=1)
    return None


def save(db: Any, uid: str, body: Session, tz: int | None) -> dict[str, Any]:
    if body.kind not in KINDS or not ID.match(body.id):
        raise HTTPException(status_code=422, detail="That is not a calm session Bubbles knows.")
    now = datetime.now(timezone.utc)
    local = W.local_now(now, W.tz_offset(tz) if tz is not None else 0)
    night = night_of(local) if tz is not None else None   # without the person's clock the evening is not guessed
    payload = {"kind": body.kind, "minutes": round(body.minutes, 1), "date": local.date().isoformat(), "night": night.isoformat() if night else None,
               "mood_before": body.mood_before, "mood_after": body.mood_after}
    doc_store.put(db, uid, KIND, body.id, payload, when=now.isoformat())   # the same id again replaces it: a retry never counts twice
    out: dict[str, Any] = {"status": "success", "session": payload}
    if body.mood_after == LOW_MOOD:
        out["support"] = Mind.ROUGH_DAY_NOTE
    return out


def sessions(db: Any, uid: str) -> list[dict[str, Any]]:
    """Newest first, each a plain dict (the document's payload and its key)."""
    return [{**d["payload"], "id": d["key"]} for d in doc_store.list_docs(db, uid, KIND, KEEP)]


def minutes_by_night(db: Any, uid: str) -> dict[date, float]:
    """Evening minutes per night, for the association engine. Daytime sessions have no night and are left out."""
    out: dict[date, float] = {}
    for s in sessions(db, uid):
        try:
            night = date.fromisoformat(str(s.get("night"))[:10])
            minutes = float(s.get("minutes"))
        except (TypeError, ValueError):
            continue
        out[night] = round(out.get(night, 0.0) + minutes, 1)
    return out


def summarize(items: list[dict[str, Any]], today: date, days: int = 30) -> dict[str, Any]:
    """Plain counts for the last ``days`` days. Mood is counted only for sessions where the person tapped both, and only said as a count."""
    since = today - timedelta(days=days - 1)
    recent = [s for s in items if str(s.get("date"))[:10] >= since.isoformat()]
    rated = [s for s in recent if isinstance(s.get("mood_before"), int) and isinstance(s.get("mood_after"), int)]
    kinds: dict[str, int] = {}
    for s in recent:
        kinds[s["kind"]] = kinds.get(s["kind"], 0) + 1
    return {"days": days, "count": len(recent), "minutes": round(sum(float(s.get("minutes") or 0) for s in recent), 1),
            "days_used": len({str(s.get("date"))[:10] for s in recent}), "by_kind": kinds,
            "rated": len(rated), "better": sum(s["mood_after"] > s["mood_before"] for s in rated),
            "same": sum(s["mood_after"] == s["mood_before"] for s in rated), "worse": sum(s["mood_after"] < s["mood_before"] for s in rated),
            "recent": [{k: s.get(k) for k in ("id", "kind", "minutes", "date", "mood_before", "mood_after")} for s in recent[:5]]}


def bedtime_known(db: Any, uid: str) -> dict[str, Any] | None:
    """The bedtime Bubbles actually knows (chosen in the sleep goal, or the usual of three or more logged ones). Never a guess from a wake time."""
    goal = S.load_goal(db, uid) or {}
    logged = [str(d["bedtime"]) for d in S.load_details(db, uid, 30).values() if d.get("bedtime")]
    plan = S.winddown(float(goal.get("hours") or 8), bedtime=goal.get("bedtime"), recent_bedtimes=logged)
    return {"bedtime": plan["bedtime"], "winddown": plan["winddown"], "basis": plan["basis"]} if plan["basis"] in KNOWN_BASIS else None


def in_evening_window(local: datetime, plan: dict[str, Any]) -> bool:
    start = (W.parse_hhmm(plan["winddown"]) - OFFER_BEFORE_MIN) % 1440
    end = (W.parse_hhmm(plan["bedtime"]) + OFFER_AFTER_MIN) % 1440
    now = local.hour * 60 + local.minute
    return start <= now <= end if start <= end else now >= start or now <= end


def evening_line(db: Any, uid: str, tz: int | None = None) -> dict[str, Any] | None:
    """For GET /today: the person's bedtime, only in the evening and only when it is known. Outside the evening nothing is read at all."""
    if tz is None:
        return None
    local = W.local_now(datetime.now(timezone.utc), W.tz_offset(tz))
    if EVENING_TO <= local.hour < 15:
        return None
    plan = bedtime_known(db, uid)
    return plan if plan and in_evening_window(local, plan) else None


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    @router.post("/calm/sessions", status_code=201)
    async def add_session(body: Session, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(save, db, uid, body, W.request_tz())

    @router.get("/calm/overview")
    async def overview(days: int = Query(default=30, ge=7, le=90), authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def work() -> dict[str, Any]:
            local = W.local_now(datetime.now(timezone.utc), W.tz_offset(W.request_tz()) if W.request_tz() is not None else 0)
            return {"status": "success", "summary": summarize(sessions(db, uid), local.date(), days), "bedtime": bedtime_known(db, uid)}
        return await run_in_threadpool(work)

    return router
