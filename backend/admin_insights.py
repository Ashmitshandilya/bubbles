"""What the owner sees on the Insights, Wording and Settings previews: how the daily look and the learning loop are doing, as counts of groups of people.

**The privacy rule for all of it** (plan, Phase A): numbers about groups of at least ``MIN_GROUP`` (20) people, never one person's health data, id or words.
This module reads signed documents across people (``inbox_prefs``, ``inbox_item``, ``prediction_ledger``) only to count them. Nothing it returns holds an id, a
person's text or a number from one person's logs: every cell carries the number of different people behind it, and a cell with fewer than 20 people is returned
as ``suppressed`` with no counts at all. A grand total is shown only when it is itself 20 or more people. (Subtracting a shown cell from a shown total can still
hint at a hidden one; the cells are small named kinds, not people, and the hint is a count, never a person.)

Rates always come with a 95% interval (Wilson), never a bare percentage, and a rate is shown only once at least 20 reactions are behind it. The scans are
bounded (``SCAN_CAP`` rows), the result is cached for ten minutes and holds no user data, so opening the page never costs more than one look every ten minutes.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

import admin_wording
import doc_store
import inspector
import ops_telemetry
import prediction_ledger as ledger_mod
from ttl_cache import TTLCache

MIN_GROUP = 20
MIN_REACTIONS = 20
SCAN_CAP = 60_000
ITEM_DAYS = inspector.KEEP_DAYS
PUSH_DAYS = 14
CANARY_LIMIT = 0.05
_cache = TTLCache("admin_insights", ttl_s=600, max_entries=2)   # counts of groups of 20 or more only: no user data


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float] | None:
    """The 95% interval for k out of n (the Wilson score interval), as shares from 0 to 1. None when n is 0."""
    if n <= 0:
        return None
    p = k / n
    d = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / d
    half = z * ((p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5) / d
    return round(max(0.0, centre - half), 4), round(min(1.0, centre + half), 4)


def _scan(db: Any, kind: str) -> tuple[list[tuple[str, dict[str, Any]]], bool]:
    """(owner, payload) of every signed document of one kind, newest first, up to SCAN_CAP rows. The owner is used to count different people and is never returned."""
    out: list[tuple[str, dict[str, Any]]] = []
    start = 0
    while start < SCAN_CAP:
        rows = (db.table(doc_store.TABLE).select("*").eq("event_type", doc_store.EVENT_TYPE).eq("data->>kind", kind).order("created_at", desc=True)
                .range(start, start + 999).execute().data or [])
        for row in rows:
            payload = (row.get("data") or {}).get("payload")
            if isinstance(payload, dict) and doc_store.row_is_valid(row):
                out.append((str(row.get("user_id")), payload))
        if len(rows) < 1000:
            return out, False
        start += 1000
    return out, True


def _cell(key: str, label: str, people: set[str], counts: dict[str, int]) -> dict[str, Any]:
    """One row of a table: the numbers, or nothing at all when fewer than MIN_GROUP different people are behind it."""
    if len(people) < MIN_GROUP:
        return {"key": key, "label": label, "suppressed": True}
    positive, negative = counts.get("useful", 0) + counts.get("answered", 0), counts.get("later", 0) + counts.get("fewer", 0)
    reacted = positive + negative
    enough = reacted >= MIN_REACTIONS
    return {"key": key, "label": label, "suppressed": False, "people": len(people), "shown": sum(counts.values()), "useful": counts.get("useful", 0),
            "answered": counts.get("answered", 0), "later": counts.get("later", 0), "fewer": counts.get("fewer", 0), "no_reaction": counts.get("new", 0),
            "reactions": reacted, "rate": round(positive / reacted, 4) if enough else None, "interval": list(wilson(positive, reacted) or ()) if enough else None}


def _items(db: Any, today: date) -> dict[str, Any]:
    rows, capped = _scan(db, inspector.ITEM)
    cut = (today - timedelta(days=ITEM_DAYS)).isoformat()
    groups: dict[tuple[str, str], tuple[set[str], dict[str, int]]] = {}

    def add(group: str, key: str, uid: str, status: str) -> None:
        people, counts = groups.setdefault((group, key), (set(), {}))
        people.add(uid)
        counts[status] = counts.get(status, 0) + 1

    everyone: set[str] = set()
    for uid, p in rows:
        if str(p.get("day", "")) < cut:
            continue
        status = str(p.get("status", "new"))
        everyone.add(uid)
        add("kind", str(p.get("kind")), uid, status)
        if p.get("area"):
            add("area", str(p.get("area")), uid, status)
        add("wording", admin_wording.key_of(str(p.get("ref", ""))), uid, status)

    def table(group: str, order: list[str], labels: dict[str, str]) -> list[dict[str, Any]]:
        return [_cell(k, labels.get(k, k), *groups.get((group, k), (set(), {}))) for k in order if (group, k) in groups]

    kinds = list(admin_wording.rank.KINDS)
    areas = sorted(k for g, k in groups if g == "area")
    return {"window_days": ITEM_DAYS, "capped": capped, "people": len(everyone) if len(everyone) >= MIN_GROUP else None,
            "kinds": table("kind", kinds, {}), "areas": table("area", areas, {}),
            "wording": {w["key"]: w for w in table("wording", list(admin_wording.KEYS), {k: v["label"] for k, v in admin_wording.KEYS.items()})}}


def _prefs(db: Any, today: date) -> dict[str, Any]:
    rows, capped = _scan(db, inspector.PREFS)
    cut30 = (today - timedelta(days=30)).isoformat()
    cut_push = (today - timedelta(days=PUSH_DAYS)).isoformat()
    week = {(today - timedelta(days=k)).isoformat() for k in range(7)}
    seen: set[str] = set()
    off: set[str] = set()
    pushed_people: set[str] = set()
    push_days = opened = 0
    weekly: dict[int, int] = {}
    for uid, p in rows:
        if uid in seen or str(p.get("last_open") or "") < cut30:
            continue
        seen.add(uid)
        if p.get("enabled", True) is False:
            off.add(uid)
        days = [d for d in (p.get("pushes") or []) if isinstance(d, str) and d >= cut_push]
        opens = {o.get("d") for o in (p.get("opens") or []) if isinstance(o, dict)}
        if days:
            pushed_people.add(uid)
            push_days += len(days)
            opened += sum(1 for d in days if d in opens)
        n_week = sum(1 for d in days if d in week)
        if n_week:
            weekly[n_week] = weekly.get(n_week, 0) + 1
    big = len(seen) >= MIN_GROUP
    pushes_ok = len(pushed_people) >= MIN_GROUP
    opened_ci = wilson(opened, push_days) if pushes_ok and push_days >= MIN_REACTIONS else None
    return {
        "capped": capped, "window_days": 30,
        "opt_out": ({"people": len(seen), "off": len(off), "rate": round(len(off) / len(seen), 4), "interval": list(wilson(len(off), len(seen)) or ())} if big else None),
        "push": ({"people": len(pushed_people), "days": push_days, "opened_same_day": opened, "window_days": PUSH_DAYS, "rate": round(opened / push_days, 4),
                  "interval": list(opened_ci) if opened_ci else None} if pushes_ok else None),
        "push_week": ({"people": len(pushed_people), "by_count": {str(k): v for k, v in sorted(weekly.items())}} if pushes_ok else None)}


def _ledger(db: Any) -> list[dict[str, Any]]:
    rows, _capped = _scan(db, "prediction_ledger")
    per: dict[str, dict[str, Any]] = {}
    seen: set[tuple[str, str]] = set()
    for uid, p in rows:
        for key, s in (p.get("stats") or {}).items():
            if (uid, key) in seen or not isinstance(s, dict):
                continue
            seen.add((uid, key))
            hit, miss = int(s.get("hit", 0) or 0), int(s.get("miss", 0) or 0)
            if hit + miss == 0:
                continue
            cell = per.setdefault(key, {"people": set(), "right": 0, "of": 0, "earned": 0, "doubted": 0})
            cell["people"].add(uid)
            cell["right"] += hit
            cell["of"] += hit + miss
            total, rate = hit + miss, hit / (hit + miss)
            cell["earned"] += int(total >= ledger_mod.MIN_SCORED and rate >= ledger_mod.EARNED)
            cell["doubted"] += int(total >= ledger_mod.MIN_SCORED and rate < ledger_mod.DOUBTED)
    out = []
    for x, y, _lag, ylabel, low, _high in ledger_mod.LINKS:
        key = ledger_mod.key(x, y)
        cell = per.get(key)
        label = f"After {low}: {ylabel}"
        if not cell or len(cell["people"]) < MIN_GROUP:
            out.append({"link": key, "label": label, "suppressed": True})
            continue
        ci = wilson(cell["right"], cell["of"]) if cell["of"] >= MIN_REACTIONS else None
        out.append({"link": key, "label": label, "suppressed": False, "people": len(cell["people"]), "right": cell["right"], "of": cell["of"],
                    "rate": round(cell["right"] / cell["of"], 4), "interval": list(ci) if ci else None,
                    "earned_people": cell["earned"], "doubted_people": cell["doubted"]})
    return out


def collect(db: Any, now: datetime | None = None, *, fresh: bool = False) -> dict[str, Any]:
    """Counts of groups from people's own documents. Cached ten minutes (``fresh`` skips the cache)."""
    now = now or datetime.now(timezone.utc)

    def compute() -> dict[str, Any]:
        today = now.date()
        return {"generated_at": now.isoformat(), "min_group": MIN_GROUP, "items": _items(db, today), "prefs": _prefs(db, today), "ledger": _ledger(db)}
    if fresh:
        return compute()
    return _cache.get_or_compute("all", compute)


# --- the inspector's own record (technical events, no people) -------------------------------------------------------------------------

def _day(at: str) -> str:
    return str(at)[:10]


def runs_view(since: datetime) -> dict[str, Any]:
    """The nightly batches and the canary since ``since``, from the technical events (whole-number counts only)."""
    rows, capped, source = ops_telemetry.stored_events(since, ["inspector", "error"])
    batches = [e for e in rows if e["kind"] == "inspector" and (e.get("data") or {}).get("event") == "batch"]
    canaries = [e for e in rows if e["kind"] == "inspector" and (e.get("data") or {}).get("event") == "canary"]
    failures = sum(1 for e in rows if e["kind"] == "error" and (e.get("data") or {}).get("component") == "inspector")
    totals = {k: sum(int((e["data"] or {}).get(k, 0) or 0) for e in batches) for k in ("inspected", "skipped", "failed", "over_budget", "items", "pushed", "tripped", "partial")}
    durations = sorted(int((e["data"] or {}).get("duration_ms", 0) or 0) for e in batches)
    by_day: dict[str, dict[str, int]] = {}
    for e in batches:
        d = by_day.setdefault(_day(e["at"]), {"runs": 0, "inspected": 0, "failed": 0, "items": 0, "pushed": 0, "tripped": 0})
        d["runs"] += 1
        for k in ("inspected", "failed", "items", "pushed", "tripped"):
            d[k] += int((e["data"] or {}).get(k, 0) or 0)
    canary_by_day: dict[str, dict[str, int]] = {}
    for e in sorted(canaries, key=lambda e: e["at"]):
        canary_by_day[_day(e["at"])] = {"people": int(e["data"].get("canary_people", 0) or 0), "false": int(e["data"].get("canary_false", 0) or 0)}
    series = []
    for day, v in sorted(canary_by_day.items()):
        ci = wilson(v["false"], v["people"])
        series.append({"day": day, **v, "rate": round(v["false"] / v["people"], 4) if v["people"] else None, "interval": list(ci) if ci else None})
    latest = series[-1] if series else None
    return {
        "source": source, "capped": capped,
        "runs": {"count": len(batches), **totals, "failures_recorded": failures, "median_ms": durations[len(durations) // 2] if durations else None,
                 "longest_ms": durations[-1] if durations else None, "daily": [{"day": k, **v} for k, v in sorted(by_day.items())]},
        "canary": {"limit": CANARY_LIMIT, "latest": latest, "daily": series, "alert": bool(latest and latest["rate"] is not None and latest["rate"] > CANARY_LIMIT)}}


def push_preview(per_week: int, weekly: dict[str, Any] | None) -> str | None:
    """"This would have sent 12% fewer phone notifications last week": from how many people got 1, 2 or 3 this week. None when fewer than 20 people got any."""
    if not weekly:
        return None
    sent = sum(int(k) * v for k, v in weekly["by_count"].items())
    would = sum(min(int(k), per_week) * v for k, v in weekly["by_count"].items())
    if sent <= 0:
        return None
    if would >= sent:
        return "No change: nobody got more than that last week."
    return f"This would have sent {round(100 * (sent - would) / sent)}% fewer phone notifications from the daily look in the last 7 days ({sent} down to {would})."
