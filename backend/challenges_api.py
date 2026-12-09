"""Private challenges routes: ``app.include_router(challenges_api.build_router(get_user, db))``. The rules are in challenges.py.

GET    /challenges                      the purpose (on or off) and the challenges you host or have joined
POST   /challenges                      start one: name, goal, start day, your name (challenges consent)
POST   /challenges/join                 join with an invite code and the name you want to use
POST   /challenges/{cid}/invite         make a one-time code (host only, valid 48 hours)
POST   /challenges/{cid}/mark           tick a day done or not yet, or clear it (your own marks only)
POST   /challenges/{cid}/fill           tick a day from your own log, if the log meets the goal (returns only met: true or false)
POST   /challenges/{cid}/leave          leave at once (your marks go); the host leaving ends it for everyone
"""
from __future__ import annotations

from typing import Any, Callable

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

import challenges as C


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    async def body_of(request: Request) -> dict:
        try:
            body = await request.json()
        except (ValueError, RecursionError):
            raise HTTPException(status_code=422, detail="Send a JSON body.")
        if not isinstance(body, dict):
            raise HTTPException(status_code=422, detail="Send a JSON object.")
        return body

    def private(data: dict) -> JSONResponse:
        return JSONResponse(data, headers={"Cache-Control": "no-store"})

    @router.get("/challenges")
    async def overview_route(authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return private(await run_in_threadpool(C.overview, db, uid))

    @router.post("/challenges")
    async def create_route(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return private(await run_in_threadpool(C.create, db, uid, await body_of(request)))

    @router.post("/challenges/join")
    async def join_route(request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return private(await run_in_threadpool(C.join, db, uid, await body_of(request)))

    @router.post("/challenges/{cid}/invite")
    async def invite_route(cid: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return private(await run_in_threadpool(C.invite, db, uid, cid))

    @router.post("/challenges/{cid}/mark")
    async def mark_route(cid: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return private(await run_in_threadpool(C.mark, db, uid, cid, await body_of(request)))

    @router.post("/challenges/{cid}/fill")
    async def fill_route(cid: str, request: Request, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return private(await run_in_threadpool(C.fill, db, uid, cid, await body_of(request)))

    @router.post("/challenges/{cid}/leave")
    async def leave_route(cid: str, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return private(await run_in_threadpool(C.leave, db, uid, cid))

    return router
