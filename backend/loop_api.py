"""What Bubbles keeps working on between conversations (plan 5.4 to 5.7), as the person's own pages.

  GET  /me/reviews                  the weekly reviews and monthly letters, newest first
  GET  /me/experiments              the running test, the finished ones, and every test with whether it can be started
  POST /me/experiments              {"cat": "<catalogue id>", "design": "ab" | "abab"}: start one (never while another is running)
  POST /me/experiments/{id}         {"action": "did" | "skip" | "stop"}: say whether today's step was done, or stop the test
  POST /me/shortcuts/{id}           log a shortcut shown in GET /today (a repeat of yesterday, or the person's usual); rebuilt from their logs, never from the request

Everything is the person's own: signed documents scoped to them, nothing shared, no model, no cost.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Callable, Literal

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

import experiments as X
import inspector_loop
import reviews
import routines
import wellness_common as W


class StartTest(BaseModel):
    cat: str
    design: Literal["ab", "abab"] = "ab"


class TestAction(BaseModel):
    action: Literal["did", "skip", "stop"]


def _today(tz: int | None) -> tuple[date, int]:
    off = W.tz_offset(tz or 0)
    return W.local_now(datetime.now(timezone.utc), off).date(), off


def shortcuts_for_today(db: Any, uid: str, tz: int | None) -> list[dict[str, Any]]:
    """The shortcuts that go into the Today bundle (without the entries: the server rebuilds them when one is tapped)."""
    _day, off = _today(tz)
    found = routines.shortcuts(db, uid, datetime.now(timezone.utc), off, fluid_restricted="fluid_restricted" in inspector_loop.blocked(db, uid))
    return [{k: s[k] for k in ("id", "kind", "label", "detail")} for s in found]


def experiments_view(db: Any, uid: str, tz: int | None) -> dict[str, Any]:
    today, off = _today(tz)
    rows = X.load_all(db, uid)
    live = X.running(rows)
    series = X.series_for(db, uid, off)
    goal = inspector_loop.experience_of(db, uid).get("goal")
    return {"status": "success", "running": X.public(live, today) if live else None,
            "finished": [X.public(r) for r in rows if r["status"] in ("finished", "stopped")][:6],
            "catalogue": X.catalogue_view(series, today, goal, inspector_loop.blocked(db, uid))}


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    @router.get("/me/reviews")
    async def reviews_list(authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return {"status": "success", "reviews": await run_in_threadpool(reviews.list_public, db, uid)}

    @router.get("/me/experiments")
    async def experiments_get(authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(experiments_view, db, uid, W.request_tz())

    @router.post("/me/experiments")
    async def experiments_start(body: StartTest, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def start() -> dict[str, Any]:
            today, off = _today(W.request_tz())
            if body.cat not in X.CATALOGUE:
                raise HTTPException(status_code=422, detail="That is not one of the tests.")
            outcome = X.fits(body.cat, X.series_for(db, uid, off), today, None, inspector_loop.blocked(db, uid))
            if outcome is None:
                raise HTTPException(status_code=409, detail="There is not enough logged yet to compare for that test.")
            try:
                exp = X.start(db, uid, body.cat, outcome, body.design, today)
            except ValueError:
                raise HTTPException(status_code=409, detail="You already have a test running. Stop it first.")
            return {"status": "success", "experiment": X.public(exp, today)}

        return await run_in_threadpool(start)

    @router.post("/me/experiments/{exp_id}")
    async def experiments_act(exp_id: str, body: TestAction, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def act() -> dict[str, Any]:
            today, _off = _today(W.request_tz())
            try:
                exp = X.stop(db, uid, exp_id) if body.action == "stop" else X.mark_day(db, uid, exp_id, today, body.action == "did")
            except LookupError:
                raise HTTPException(status_code=404, detail="That test is not running.")
            except ValueError:
                raise HTTPException(status_code=409, detail="Today is not a day with the habit.")
            return {"status": "success", "experiment": X.public(exp, today)}

        return await run_in_threadpool(act)

    @router.post("/me/shortcuts/{shortcut_id}")
    async def shortcut_log(shortcut_id: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)

        def log() -> dict[str, Any]:
            _day, off = _today(W.request_tz())
            try:
                return routines.log_shortcut(db, uid, shortcut_id[:40], datetime.now(timezone.utc), off, fluid_restricted="fluid_restricted" in inspector_loop.blocked(db, uid))
            except LookupError:
                raise HTTPException(status_code=404, detail="That shortcut is no longer available.")

        return await run_in_threadpool(log)

    return router
