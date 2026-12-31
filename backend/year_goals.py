"""Year goals (Life OS remake): a few counts a person sets for the year ("move on 150 days"), with the share done so far (GET/PUT /me/goals).

Each goal counts days with a log of one kind in the person's own calendar year, read from the same tracker stores as Wrapped
(``wrapped._read_kind``). A goal never judges a day, has no streak and no reset: a day without a log is simply not counted, and the
words are fixed here. Only four kinds can be a goal (movement, sleep, water, mood): no weight, calories, symptoms or medicines.
The goals are a signed ``year_goals`` document per year (numbers and kinds only). Progress is cached for ten minutes per person and
year, and a tracker change clears it (``health_logs._logged``).
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import APIRouter, Body, Header, HTTPException
from starlette.concurrency import run_in_threadpool

import doc_store
import ttl_cache
import wellness_common as W
from wrapped import Unavailable, _read_kind

DOC_KIND = "year_goals"
MAX_GOALS = 4
MAX_TARGET = 366

# kind -> (tracker read by wrapped._read_kind, what the goal counts, the unit in a sentence)
KINDS: dict[str, tuple[str, str, str]] = {
    "move": ("activity", "Days I moved", "days"),
    "sleep": ("sleep", "Nights of sleep logged", "nights"),
    "water": ("hydration", "Days I logged water", "days"),
    "mood": ("mood", "Days I checked in on my mood", "days"),
}

CACHE = ttl_cache.TTLCache("year_goals", ttl_s=600, max_entries=5000)
PLAN_FROM = (12, 15)   # from 15 December the goals shown and set are next year's (the same day Wrapped opens on this one)


def goal_year(local_day: Any) -> tuple[int, bool]:
    """The year whose goals are shown, and whether it has not started yet."""
    ahead = (local_day.month, local_day.day) >= PLAN_FROM
    return (local_day.year + 1, True) if ahead else (local_day.year, False)


def clean(raw: Any) -> list[dict[str, Any]]:
    """The goals a PUT may store: at most four, one per kind, each a whole target from 1 to 366. Anything else is a 422."""
    if not isinstance(raw, list) or len(raw) > MAX_GOALS:
        raise HTTPException(status_code=422, detail=f"goals must be a list of up to {MAX_GOALS}")
    out: list[dict[str, Any]] = []
    for item in raw:
        kind = item.get("kind") if isinstance(item, dict) else None
        target = item.get("target") if isinstance(item, dict) else None
        if kind not in KINDS:
            raise HTTPException(status_code=422, detail="that kind of goal isn't offered")
        if any(g["kind"] == kind for g in out):
            raise HTTPException(status_code=422, detail="each kind of goal can be set once")
        if isinstance(target, bool) or not isinstance(target, int) or not 1 <= target <= MAX_TARGET:
            raise HTTPException(status_code=422, detail=f"a target is a whole number from 1 to {MAX_TARGET}")
        out.append({"kind": kind, "target": target})
    return out


def progress(goals: list[dict[str, Any]], days_by_kind: dict[str, int]) -> list[dict[str, Any]]:
    """Each goal with its count so far and the share done (capped at 100), in fixed words."""
    rows = []
    for g in goals:
        _table, label, unit = KINDS[g["kind"]]
        done = int(days_by_kind.get(g["kind"], 0))
        target = int(g["target"])
        rows.append({"kind": g["kind"], "label": label, "target": target, "done": done, "percent": min(100, round(done * 100 / target)),
                     "words": f"{done} of {target} {unit}" if done < target else f"{target} {unit} reached"})
    return rows


def count_days(db: Any, uid: str, kinds: list[str], year: int, off: int) -> dict[str, int]:
    """Distinct local days with at least one log of each kind in the year."""
    return {k: len({d for d, _ in _read_kind(db, uid, KINDS[k][0], year, off)}) for k in kinds}


def page(db: Any, uid: str, *, now: datetime | None = None, tz: int | None = None,
         counter: Callable[[Any, str, list[str], int, int], dict[str, int]] = count_days) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    off = W.tz_offset(tz if tz is not None else 0)
    year, ahead = goal_year(W.local_now(now, off).date())
    goals = clean((doc_store.get(db, uid, DOC_KIND, str(year)) or {}).get("goals") or [])
    offered = [{"kind": k, "label": label} for k, (_t, label, _u) in KINDS.items()]
    base = {"status": "success", "year": year, "starts_later": ahead, "offered": offered}
    if not goals:
        return {**base, "goals": []}
    if ahead:   # nothing to count yet: every goal starts at 0 on 1 January
        return {**base, "goals": progress(goals, {})}
    kinds = [g["kind"] for g in goals]

    def compute() -> dict[str, Any]:
        return {"year": year, "days": counter(db, uid, kinds, year, off)}
    try:
        cached = CACHE.get_or_compute(uid, compute)
        if cached.get("year") != year or any(k not in cached["days"] for k in kinds):   # counted before the year turned or a goal was added
            CACHE.invalidate(uid)
            cached = compute()
        days = cached["days"]
    except Unavailable:
        return {**base, "goals": [], "unavailable": True}
    return {**base, "goals": progress(goals, days)}


def forget(uid: str) -> None:
    """A tracker entry or a goal changed: the progress is recounted on the next read."""
    CACHE.invalidate(str(uid))


def build_router(get_user: Callable[[str | None], Any], db: Any) -> APIRouter:
    router = APIRouter()

    @router.get("/me/goals")
    async def read(authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        return await run_in_threadpool(lambda: page(db, str(user.id), tz=W.request_tz()))

    @router.put("/me/goals")
    async def write(body: dict = Body(...), authorization: str | None = Header(default=None)):
        user = await run_in_threadpool(get_user, authorization)
        uid = str(user.id)
        goals = clean(body.get("goals"))
        tz = W.request_tz()

        def save() -> dict[str, Any]:
            year, _ahead = goal_year(W.local_now(datetime.now(timezone.utc), W.tz_offset(tz if tz is not None else 0)).date())
            doc_store.put(db, uid, DOC_KIND, str(year), {"goals": goals})
            forget(uid)
            return page(db, uid, tz=tz)
        return await run_in_threadpool(save)

    return router
