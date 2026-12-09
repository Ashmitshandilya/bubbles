"""The "For you" inbox and the daily look.

  GET  /me/inbox              today's items (also part of GET /today); the first open of a day runs the cheap steps inline
  POST /me/inbox/{id}         {"action": "useful" | "later" | "fewer" | "answer", "option": "<id of one of the item's options>"}
  PUT  /me/inbox/prefs        {"enabled": true | false}: the Settings switch "Let Bubbles look over my logs each day"
  POST /internal/inspect/run  header X-Cron-Secret (the same BUBBLES_CRON_SECRET the phone reminders use); anything else is the same plain 404.
                              After the batch it starts the nightly false-insight canary (once a day) and checks the admin alerts.

Everything is the person's own: items are signed documents scoped to them, and the cron answer is counts only (no id, no text).
"""
from __future__ import annotations

import threading
from typing import Any, Callable, Literal

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import admin_alerts
import inspector
import inspector_canary
import uptime_state
import wellness_common as W
from push_api import cron_secret_ok

_running = threading.Lock()   # one API process (DEPLOY.md); the per-day run document is the real lock


class InboxAction(BaseModel):
    action: Literal["useful", "later", "fewer", "answer"]
    option: str | None = Field(default=None, max_length=40)


class InboxPrefs(BaseModel):
    enabled: bool


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    async def uid_of(authorization: str | None) -> str:
        return str((await run_in_threadpool(get_user, authorization)).id)

    @router.get("/me/inbox")
    async def inbox(authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return {"status": "success", **await run_in_threadpool(inspector.today, db, uid, W.request_tz())}

    @router.post("/me/inbox/{item_id}")
    async def act(item_id: str, body: InboxAction, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        try:
            return await run_in_threadpool(lambda: inspector.respond(db, uid, item_id[:120], body.action, body.option, tz=W.request_tz()))
        except LookupError:
            raise HTTPException(status_code=404, detail="That item is not in your inbox.")
        except ValueError as exc:
            if str(exc) == "done":
                raise HTTPException(status_code=409, detail="You already answered that one.")
            raise HTTPException(status_code=422, detail="That is not one of this item's choices.")

    @router.put("/me/inbox/prefs")
    async def prefs(body: InboxPrefs, authorization: str | None = Header(default=None)):
        uid = await uid_of(authorization)
        return await run_in_threadpool(inspector.set_enabled, db, uid, body.enabled)

    return router


def _after(db: Any) -> None:
    """Once the batch is done: tonight's false-insight canary (a background thread, at most once a day) and a look at the alerts (a phone message only if the
    owner switched it on and something new turned on). Neither can change the answer."""
    try:
        inspector_canary.maybe_run()
        admin_alerts.check_and_notify(db)
    except Exception:  # noqa: BLE001
        pass


def build_cron_router(db: Any) -> APIRouter:
    router = APIRouter()

    # Every method is registered so a wrong method, an unset secret and a wrong secret are all the same 404 (a 405 would show the route exists).
    @router.api_route("/internal/inspect/run", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"], include_in_schema=False)
    async def run(request: Request, x_cron_secret: str | None = Header(default=None)):
        if request.method != "POST" or not cron_secret_ok(x_cron_secret):
            raise HTTPException(status_code=404, detail="Not Found")
        if not _running.acquire(blocking=False):
            return {"status": "success", "skipped": "already_running"}
        try:
            out = await run_in_threadpool(inspector.run_batch, db)
            uptime_state.mark_look()
            await run_in_threadpool(_after, db)
            return {"status": "success", **out}
        finally:
            _running.release()

    return router
