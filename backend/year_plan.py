"""Your year, your week (Life OS remake, planner reel): the year's focus map and this week's plan (GET/PUT /me/focus, GET/PUT /me/week).

The focus map is a few areas of life the person picks for the year (Health, Mind, Cycle and so on), each with up to three short notes in their
own words ("Walk after dinner"). The week plan is up to three things for this week, ticked when done; it starts empty each Monday and last
week's simply stays where it was, nothing carried over or marked missed. Together with the year goals (year_goals.py) and Today's habits this
is the year, week and day ladder. All text is the person's own words, so every note goes through the safety engine first; crisis wording is
answered and nothing from that save is kept. Signed documents: ``focus``/``YYYY`` and ``week_plan``/``YYYY-Www``.
"""
from __future__ import annotations

import re
import secrets
from datetime import date, datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter, Body, Header, HTTPException
from starlette.concurrency import run_in_threadpool

import doc_store
import wellness_common as W
from safety_gate import safety_gate
from year_goals import goal_year

FOCUS_KIND, WEEK_KIND = "focus", "week_plan"
AREAS = {"health": "Health", "mind": "Mind", "cycle": "Cycle", "fitness": "Fitness", "quit": "Quit", "family": "Family",
         "learning": "Learning", "work": "Work", "money": "Money", "people": "Relationships"}
MAX_AREAS = 6
MAX_NOTES = 3
NOTE_MAX = 60
MAX_WEEK = 3
WEEK_ITEM_MAX = 80


def _today(tz: int | None, now: datetime | None = None) -> date:
    return W.local_now(now or datetime.now(timezone.utc), W.tz_offset(tz if tz is not None else 0)).date()


def _words(raw: Any, limit: int, what: str) -> str:
    if not isinstance(raw, str):
        raise HTTPException(status_code=422, detail=f"each {what} must be words")
    out = re.sub(r"\s+", " ", raw).strip()
    if len(out) > limit:
        raise HTTPException(status_code=422, detail=f"keep each {what} to {limit} characters")
    return out


def clean_focus(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list) or len(raw) > MAX_AREAS:
        raise HTTPException(status_code=422, detail=f"pick up to {MAX_AREAS} areas")
    out: list[dict[str, Any]] = []
    for item in raw:
        area = item.get("area") if isinstance(item, dict) else None
        if area not in AREAS or any(a["area"] == area for a in out):
            raise HTTPException(status_code=422, detail="each area once, from the list")
        notes = item.get("notes", [])
        if not isinstance(notes, list) or len(notes) > MAX_NOTES:
            raise HTTPException(status_code=422, detail=f"up to {MAX_NOTES} notes for each area")
        out.append({"area": area, "notes": [n for n in (_words(x, NOTE_MAX, "note") for x in notes) if n]})
    return out


def week_key(day: date) -> str:
    year, week, _ = day.isocalendar()
    return f"{year}-W{week:02d}"


def clean_week(raw: Any, known: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not isinstance(raw, list) or len(raw) > MAX_WEEK:
        raise HTTPException(status_code=422, detail=f"up to {MAX_WEEK} things for the week")
    ids = {k["id"] for k in known}
    out: list[dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict) or not isinstance(item.get("done", False), bool):
            raise HTTPException(status_code=422, detail="each thing needs words and done true or false")
        text = _words(item.get("text"), WEEK_ITEM_MAX, "thing")
        if text:
            keep = item.get("id") if item.get("id") in ids else secrets.token_hex(4)
            out.append({"id": keep, "text": text, "done": bool(item.get("done", False))})
    return out


def focus_page(db: Any, uid: str, today: date) -> dict[str, Any]:
    year, later = goal_year(today)
    stored = (doc_store.get(db, uid, FOCUS_KIND, str(year)) or {}).get("areas") or []
    areas = [{"area": a["area"], "label": AREAS[a["area"]], "notes": [n for n in a.get("notes", []) if isinstance(n, str)]}
             for a in stored if isinstance(a, dict) and a.get("area") in AREAS]
    return {"year": year, "starts_later": later, "areas": areas, "offered": [{"area": k, "label": v} for k, v in AREAS.items()],
            "max_areas": MAX_AREAS, "max_notes": MAX_NOTES, "note_max": NOTE_MAX}


def week_page(db: Any, uid: str, today: date) -> dict[str, Any]:
    stored = (doc_store.get(db, uid, WEEK_KIND, week_key(today)) or {}).get("items") or []
    items = [i for i in stored if isinstance(i, dict) and isinstance(i.get("id"), str) and isinstance(i.get("text"), str)]
    monday = date.fromordinal(today.toordinal() - today.weekday())
    done = sum(1 for i in items if i.get("done"))
    words = f"{done} of {len(items)} done" if items else "Nothing planned for this week yet"
    return {"week": week_key(today), "starts": monday.isoformat(), "items": items, "words": words, "max": MAX_WEEK, "item_max": WEEK_ITEM_MAX}


def save_focus(db: Any, uid: str, raw: Any, today: date) -> dict[str, Any]:
    areas = clean_focus(raw)
    blocked = safety_gate(*(n for a in areas for n in a["notes"]))
    if blocked:
        return {**focus_page(db, uid, today), "safety": blocked}
    year, _ = goal_year(today)
    doc_store.put(db, uid, FOCUS_KIND, str(year), {"areas": areas})
    return {**focus_page(db, uid, today), "safety": None}


def save_week(db: Any, uid: str, raw: Any, today: date) -> dict[str, Any]:
    key = week_key(today)
    items = clean_week(raw, (doc_store.get(db, uid, WEEK_KIND, key) or {}).get("items") or [])
    blocked = safety_gate(*(i["text"] for i in items))
    if blocked:
        return {**week_page(db, uid, today), "safety": blocked}
    doc_store.put(db, uid, WEEK_KIND, key, {"items": items})
    return {**week_page(db, uid, today), "safety": None}


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    @router.get("/me/focus")
    async def read_focus(authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        return await run_in_threadpool(lambda: focus_page(db, str(user.id), _today(tz)))

    @router.put("/me/focus")
    async def write_focus(body: dict = Body(...), authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        return await run_in_threadpool(lambda: save_focus(db, str(user.id), body.get("areas"), _today(tz)))

    @router.get("/me/week")
    async def read_week(authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        return await run_in_threadpool(lambda: week_page(db, str(user.id), _today(tz)))

    @router.put("/me/week")
    async def write_week(body: dict = Body(...), authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        tz = W.request_tz()
        return await run_in_threadpool(lambda: save_week(db, str(user.id), body.get("items"), _today(tz)))

    return router
