"""Routes of the launch kit (launch_kit.py): invite links, the Android waitlist and the list of reviewed evidence pages.

Public routes (no sign-in): GET /invite/{code}, POST /waitlist/android, POST /waitlist/android/remove, GET /learn/reviewed. Each is
rate-limited by address here and by the shared public limiter in main.py, and none reveals whether a code or an address exists
beyond the one fact a visitor needs.
The signed-in routes are the person's own: GET/POST/PUT/DELETE /me/invite and POST /me/invite/redeem.
"""
from __future__ import annotations

from typing import Any, Callable

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import launch_kit as kit
from chat_pipeline import RateLimiter

_waitlist_limiter = RateLimiter(limit=6, window=3600.0)   # a handful of tries an hour from one address
_look_limiter = RateLimiter(limit=60, window=60.0)


class InviteMake(BaseModel):
    show_name: bool = False


class Redeem(BaseModel):
    code: str = Field(max_length=40)


class WaitlistJoin(BaseModel):
    email: str = Field(max_length=254)
    consent: bool
    consent_version: str = Field(max_length=20)


class WaitlistLeave(BaseModel):
    email: str = Field(max_length=254)


def build_router(get_user: Callable[[str | None], Any], db: Any, ip_of: Callable[[Request], str]) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    def display_name(uid: str) -> str | None:
        try:
            rows = db.table("profiles").select("display_name").eq("id", uid).limit(1).execute().data or []
            return (rows[0].get("display_name") if rows else None) or None
        except Exception:  # noqa: BLE001
            return None

    def too_fast(limiter: Any, request: Request) -> None:
        if not limiter.allow("ip:" + ip_of(request)):
            raise HTTPException(status_code=429, detail="You're going a little fast. Please wait a moment and try again.")

    # ---- public
    @router.get("/invite/{code}")
    async def look_up_invite(code: str, request: Request):
        too_fast(_look_limiter, request)
        return await run_in_threadpool(kit.look_up, db, code)

    @router.post("/waitlist/android")
    async def join_waitlist(body: WaitlistJoin, request: Request):
        too_fast(_waitlist_limiter, request)
        if not body.consent:
            raise HTTPException(status_code=422, detail="Please tick the box so we know you want the email.")
        try:
            return await run_in_threadpool(kit.join_waitlist, db, body.email, body.consent_version)
        except ValueError as exc:
            if str(exc) == "consent":
                raise HTTPException(status_code=409, detail="This page is out of date. Please reload it and try again.")
            raise HTTPException(status_code=422, detail="That does not look like an email address.")

    @router.post("/waitlist/android/remove")
    async def leave_waitlist(body: WaitlistLeave, request: Request):
        too_fast(_waitlist_limiter, request)
        try:
            return await run_in_threadpool(kit.leave_waitlist, db, body.email)
        except ValueError:
            raise HTTPException(status_code=422, detail="That does not look like an email address.")

    @router.get("/learn/reviewed")
    async def learn_reviewed(request: Request):
        too_fast(_look_limiter, request)
        return {"reviewed": await run_in_threadpool(kit.reviewed_slugs, db)}

    # ---- the signed-in person's own link
    @router.get("/me/invite")
    async def my_invite(authorization: str | None = Header(default=None)):
        return await run_in_threadpool(kit.my_invite, db, await uid_of(authorization))

    @router.post("/me/invite")
    async def make_invite(body: InviteMake, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        try:
            return await run_in_threadpool(kit.make_invite, db, uid, body.show_name, display_name(uid))
        except Exception:  # noqa: BLE001 - the tables are not there yet
            raise HTTPException(status_code=503, detail="Invite links are not switched on yet.")

    @router.put("/me/invite")
    async def change_invite(body: InviteMake, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(kit.set_show_name, db, uid, body.show_name, display_name(uid))

    @router.delete("/me/invite")
    async def stop_invite(authorization: str | None = Header(default=None)):
        return await run_in_threadpool(kit.stop_invite, db, await uid_of(authorization))

    @router.post("/me/invite/redeem")
    async def redeem_invite(body: Redeem, authorization: str | None = Header(default=None)):
        return await run_in_threadpool(kit.redeem, db, await uid_of(authorization), body.code)

    return router
