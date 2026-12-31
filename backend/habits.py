"""Habits (Life OS remake, planner reel): a short checklist a person writes themselves ("Move 30 minutes", "Phone down by 10"), ticked each day
it is due (GET/PUT /me/habits, POST /me/habits/{id}/day).

Forgiving by design: there is no streak and nothing resets. Each habit shows the last seven days it could be ticked, as dots, and "Done on 4 of
the last 6 days it was due". A day not ticked is simply not done; a day it isn't due doesn't count. Only today and yesterday can be ticked, so a
missed tick can be put right the next morning. The names are the person's own words: each goes through the safety engine before it is stored,
and crisis wording is answered and never kept (the same rule as setup's free text). Signed documents: ``habits``/``list`` holds the habits,
``habit_days``/``YYYY-MM`` the ticked days per habit (dates only).
"""
from __future__ import annotations

import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from fastapi import APIRouter, Body, Header, HTTPException
from starlette.concurrency import run_in_threadpool

import doc_store
import wellness_common as W
from safety_engine import assess_safety, emergency_response, urgent_fallback_response

LIST_KIND, LIST_KEY, DAYS_KIND = "habits", "list", "habit_days"
MAX_HABITS = 8
NAME_MAX = 40
WINDOW = 7


def _today(tz: int | None, now: datetime | None = None) -> date:
    return W.local_now(now or datetime.now(timezone.utc), W.tz_offset(tz if tz is not None else 0)).date()


def load(db: Any, uid: str) -> list[dict[str, Any]]:
    raw = (doc_store.get(db, uid, LIST_KIND, LIST_KEY) or {}).get("habits") or []
    return [h for h in raw if isinstance(h, dict) and isinstance(h.get("id"), str) and isinstance(h.get("name"), str)]


def _ticks(db: Any, uid: str, months: set[str]) -> dict[str, set[str]]:
    """habit id -> the ticked dates (ISO) in the given months."""
    out: dict[str, set[str]] = {}
    for m in months:
        done = (doc_store.get(db, uid, DAYS_KIND, m) or {}).get("done") or {}
        for hid, days in done.items():
            if isinstance(days, list):
                out.setdefault(hid, set()).update(d for d in days if isinstance(d, str))
    return out


def clean(raw: Any, existing: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """The list a PUT may store, and a safety answer when a name held crisis wording (that name is dropped, never stored)."""
    if not isinstance(raw, list) or len(raw) > MAX_HABITS:
        raise HTTPException(status_code=422, detail=f"habits must be a list of up to {MAX_HABITS}")
    known = {h["id"] for h in existing}
    out: list[dict[str, Any]] = []
    safety = None
    for item in raw:
        if not isinstance(item, dict):
            raise HTTPException(status_code=422, detail="each habit needs a name")
        name = " ".join(str(item.get("name") or "").replace(chr(0), "").split())[:NAME_MAX]
        if not name:
            raise HTTPException(status_code=422, detail="each habit needs a name")
        days = item.get("days", list(range(7)))
        if not isinstance(days, list) or not days or any(isinstance(d, bool) or not isinstance(d, int) or not 0 <= d <= 6 for d in days):
            raise HTTPException(status_code=422, detail="days are 0 (Monday) to 6 (Sunday), at least one")
        a = assess_safety(name)
        if a.state in ("URGENT", "EMERGENCY") or a.crisis:
            safety = {"level": a.level, "state": a.state,
                      "message": emergency_response(a) if (a.state == "EMERGENCY" or a.crisis) else urgent_fallback_response(a)}
            continue
        hid = item.get("id") if item.get("id") in known else secrets.token_hex(4)
        out.append({"id": hid, "name": name, "days": sorted(set(days))})
    return out, safety


def view(habits: list[dict[str, Any]], ticks: dict[str, set[str]], today: date) -> list[dict[str, Any]]:
    """Each habit with today's state, the last seven days as dots and one forgiving sentence."""
    rows = []
    for h in habits:
        days = set(h.get("days") or range(7))
        week = []
        for i in range(WINDOW - 1, -1, -1):
            d = today - timedelta(days=i)
            week.append({"date": d.isoformat(), "due": d.weekday() in days, "done": d.isoformat() in ticks.get(h["id"], set())})
        due = [w for w in week if w["due"]]
        done = sum(1 for w in due if w["done"])
        words = (f"Done on {done} of the last {len(due)} days it was due" if due else "Not due in the last week")
        rows.append({"id": h["id"], "name": h["name"], "days": sorted(days), "due_today": today.weekday() in days,
                     "done_today": week[-1]["done"], "done_yesterday": week[-2]["done"], "week": week, "words": words})
    return rows


def page(db: Any, uid: str, today: date) -> dict[str, Any]:
    habits = load(db, uid)
    months = {(today - timedelta(days=i)).strftime("%Y-%m") for i in range(WINDOW)}
    return {"status": "success", "date": today.isoformat(), "habits": view(habits, _ticks(db, uid, months) if habits else {}, today)}


def tick(db: Any, uid: str, hid: str, done: bool, day: date, today: date) -> dict[str, Any]:
    if day not in (today, today - timedelta(days=1)):
        raise HTTPException(status_code=422, detail="only today and yesterday can be ticked")
    if not any(h["id"] == hid for h in load(db, uid)):
        raise HTTPException(status_code=404, detail="Habit not found")
    key = day.strftime("%Y-%m")
    doc = doc_store.get(db, uid, DAYS_KIND, key) or {}
    done_map = {k: list(v) for k, v in (doc.get("done") or {}).items() if isinstance(v, list)}
    days = set(done_map.get(hid, []))
    (days.add if done else days.discard)(day.isoformat())
    done_map[hid] = sorted(days)
    doc_store.put(db, uid, DAYS_KIND, key, {"done": done_map})
    return page(db, uid, today)


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    @router.get("/me/habits")
    async def read(authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        return await run_in_threadpool(lambda: page(db, str(user.id), _today(tz)))

    @router.put("/me/habits")
    async def write(body: dict = Body(...), authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        uid, tz = str(user.id), W.request_tz()

        def save() -> dict[str, Any]:
            habits, safety = clean(body.get("habits"), load(db, uid))
            doc_store.put(db, uid, LIST_KIND, LIST_KEY, {"habits": habits})
            return {**page(db, uid, _today(tz)), "safety": safety}
        return await run_in_threadpool(save)

    @router.post("/me/habits/{hid}/day")
    async def mark(hid: str, body: dict = Body(...), authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        if not isinstance(body.get("done"), bool):
            raise HTTPException(status_code=422, detail="done must be true or false")

        def save() -> dict[str, Any]:
            today = _today(tz)
            raw = body.get("date")
            try:
                day = date.fromisoformat(raw) if isinstance(raw, str) else today
            except ValueError:
                raise HTTPException(status_code=422, detail="date must be YYYY-MM-DD") from None
            return tick(db, str(user.id), hid, body["done"], day, today)
        return await run_in_threadpool(save)

    return router
