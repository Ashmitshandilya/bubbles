"""One line a day (Life OS remake, planner reel): a single sentence about today, written on Today (GET/PUT /me/line).

Private from the AI, always: no chat, summary, insight or other model context reads these lines, so there is no switch for it. A line is the
person's own words, so it goes through the safety engine first; urgent or crisis wording is answered by the safety message and nothing is
kept (the same rule as the journal). Only today's line can be written or cleared. The page also shows the line from this same date in up to
five earlier years, the "one line a day" diary idea. Signed documents: ``day_line``/``YYYY-MM-DD``, one per day.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter, Body, Header, HTTPException
from starlette.concurrency import run_in_threadpool

import doc_store
import wellness_common as W
from safety_gate import safety_gate

KIND = "day_line"
LINE_MAX = 200
YEARS_BACK = 5


def _today(tz: int | None, now: datetime | None = None) -> date:
    return W.local_now(now or datetime.now(timezone.utc), W.tz_offset(tz if tz is not None else 0)).date()


def clean(raw: Any) -> str:
    if not isinstance(raw, str):
        raise HTTPException(status_code=422, detail="text must be words")
    line = re.sub(r"\s+", " ", raw).strip()
    if len(line) > LINE_MAX:
        raise HTTPException(status_code=422, detail=f"keep it to {LINE_MAX} characters")
    return line


def _same_day(day: date, years: int) -> date | None:
    try:
        return day.replace(year=day.year - years)
    except ValueError:   # 29 February in a year that has none
        return None


def page(db: Any, uid: str, today: date) -> dict[str, Any]:
    earlier = {years: d for years in range(1, YEARS_BACK + 1) if (d := _same_day(today, years))}
    found = doc_store.get_many(db, uid, KIND, [today.isoformat(), *(d.isoformat() for d in earlier.values())])
    mine = found.get(today.isoformat())
    before = [{"date": d.isoformat(), "years_ago": years, "text": found[d.isoformat()]["text"]}
              for years, d in earlier.items() if isinstance((found.get(d.isoformat()) or {}).get("text"), str)]
    return {"date": today.isoformat(), "line": mine["text"] if mine and isinstance(mine.get("text"), str) else None,
            "before": before, "max": LINE_MAX}


def write(db: Any, uid: str, raw: Any, today: date) -> dict[str, Any]:
    line = clean(raw)
    if not line:
        doc_store.delete(db, uid, KIND, today.isoformat())
        return {**page(db, uid, today), "safety": None}
    blocked = safety_gate(line)
    if blocked:
        return {**page(db, uid, today), "safety": blocked}
    doc_store.put(db, uid, KIND, today.isoformat(), {"date": today.isoformat(), "text": line, "updated_at": datetime.now(timezone.utc).isoformat()})
    return {**page(db, uid, today), "safety": None}


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    @router.get("/me/line")
    async def read(authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        return await run_in_threadpool(lambda: page(db, str(user.id), _today(tz)))

    @router.put("/me/line")
    async def save(body: dict = Body(...), authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        return await run_in_threadpool(lambda: write(db, str(user.id), body.get("text"), _today(tz)))

    return router
