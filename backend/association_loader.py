"""Loads the user's logs as daily series for association_insights.analyze(), with a short in-process cache.

Every input is optional: a domain that fails to load or has nothing is just an empty series (missing is never zero).
chat_block() never blocks a chat reply: it returns the cached result, or starts one background computation and returns "".
"""
from __future__ import annotations

import threading
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any

import air_weather
import association_insights as ai
import mind_checkins as Mind
import parallel
import pattern_notices
import rag_links
import sleep_engine as S
import wellness_common as W
from health_logs import DOMAINS, list_domain

TTL_SECONDS = 1800
_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_running: set[str] = set()
_lock = threading.Lock()


def _num(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f and abs(f) != float("inf") else None


def _daily(db: Any, uid: str, slug: str, days: int, off: int, field: str, how: str) -> dict[date, float | None]:
    """Per local day: sum, max or mean of a numeric field over the entries that have it."""
    per: dict[date, list[float]] = {}
    try:
        entries = list_domain(db, slug, DOMAINS[slug], uid, days)["entries"]
    except Exception:  # noqa: BLE001 - an unreadable domain is an empty series, never an error for the others
        return {}
    for e in entries:
        v, d = _num(e.get(field)), W.local_date_of(e.get("date"), off)
        if v is None or not d:
            continue
        try:
            per.setdefault(date.fromisoformat(d[:10]), []).append(v)
        except ValueError:
            continue
    agg = {"sum": sum, "max": max, "mean": lambda xs: sum(xs) / len(xs)}[how]
    return {d: round(agg(xs), 2) for d, xs in per.items()}


CAFFEINE = ("coffee", "tea")
ALCOHOL = ("alcohol",)


def _drink_counts(db: Any, uid: str, days: int, off: int, kinds: tuple[str, ...]) -> dict[date, float | None]:
    """Per local day, how many logged drinks were of these kinds. Only days with some drink logged are counted: a day with no drink log at all is
    missing, never zero (a day with drinks logged and none of this kind is a real zero)."""
    import hydration_engine as H
    try:
        entries = list_domain(db, "hydration", DOMAINS["hydration"], uid, days)["entries"]
    except Exception:  # noqa: BLE001 - an unreadable domain is an empty series
        return {}
    per: dict[date, float] = {}
    for e in entries:
        d = W.local_date_of(e.get("date"), off)
        if not d:
            continue
        try:
            day = date.fromisoformat(d[:10])
        except ValueError:
            continue
        per[day] = per.get(day, 0.0) + (1.0 if H.normalize_type(e.get("type")) in kinds else 0.0)
    return per


HEADACHE = ("headache", "migraine")


def headache_days(db: Any, uid: str, days: int, off: int, series: dict[str, dict[date, float | None]]) -> dict[date, float | None]:
    """1 on a day a headache or migraine was logged and 0 on any other day the person logged sleep, mood, drinks or movement; a day with nothing logged is
    missing. Used only by the water test, which says plainly that a day without a logged symptom is counted as a day without one."""
    try:
        entries = list_domain(db, "symptoms", DOMAINS["symptoms"], uid, days)["entries"]
    except Exception:  # noqa: BLE001
        return {}
    hit: set[date] = set()
    for e in entries:
        name, d = str(e.get("symptom") or "").lower(), W.local_date_of(e.get("date"), off)
        if d and any(h in name for h in HEADACHE):
            try:
                hit.add(date.fromisoformat(d[:10]))
            except ValueError:
                continue
    logged = {d for name in ("sleep_hours", "mood", "hydration_ml", "activity_minutes") for d, v in (series.get(name) or {}).items() if v is not None}
    return {d: 1.0 if d in hit else 0.0 for d in logged | hit}


def _orbit_series(db: Any, uid: str, today: date, days: int) -> dict[str, dict[date, float | None]]:
    """Two 0/1 series from Orbit, covering the days since the person first used it (before that nothing is known, so nothing is compared).
    Only dates are read here, never what anyone wrote."""
    import doc_store
    def days_of(kind: str, field: str | None = None) -> set[date]:
        out: set[date] = set()
        for d in doc_store.list_docs(db, uid, kind, 400):
            try:
                out.add(date.fromisoformat(str(d["key"])[:10] if kind != "orbit_note" else str((d["payload"] or {}).get(field or "created_at"))[:10]))
            except (ValueError, KeyError, TypeError):
                continue
        return out
    try:
        tension = days_of("orbit_tension")
        connection = days_of("orbit_question")
        connection |= {d for d in days_of("orbit_note", "created_at")}
    except Exception:  # noqa: BLE001 - Orbit unreadable: no Orbit series, the other links still work
        return {}
    seen = tension | connection
    if not seen:
        return {}
    start = max(min(seen), today - timedelta(days=days))
    span = [start + timedelta(days=i) for i in range((today - start).days + 1)]
    return {"orbit_tension": {d: 1.0 if d in tension else 0.0 for d in span}, "orbit_connection": {d: 1.0 if d in connection else 0.0 for d in span}}


def _calm_series(db: Any, uid: str, now_local: datetime, days: int) -> dict[str, dict[date, float | None]]:
    """Evening minutes of calm time (breathing, wind-down, sounds) per night, from the day of the first session. A night without one is 0: before the first
    session nothing is known, so nothing is compared. Tonight is left out until 21:00, so a guess is never made about an evening that has not happened."""
    import calm_api
    try:
        per = calm_api.minutes_by_night(db, uid)
    except Exception:  # noqa: BLE001 - unreadable: no calm series, the other links still work
        return {}
    if not per:
        return {}
    today = now_local.date()
    last = today if now_local.hour >= 21 else today - timedelta(days=1)
    start = max(min(per), today - timedelta(days=days))
    return {"calm_minutes": {start + timedelta(days=i): per.get(start + timedelta(days=i), 0.0) for i in range((last - start).days + 1)}}


def local_today(tz_offset_minutes: int | None = None) -> date:
    off = W.tz_offset(tz_offset_minutes) if tz_offset_minutes is not None else (W.request_tz() or 0)
    return W.local_now(datetime.now(timezone.utc), off).date()


def load_some(db: Any, uid: str, names: set[str], days: int = 60, tz_offset_minutes: int | None = None) -> tuple[dict[str, dict[date, float | None]], date]:
    """Only the named daily series (sleep_hours, mood, hydration_ml, activity_minutes, caffeine_drinks, steps, screen_hours, calm_minutes), read side by side, and the person's local today. For a chat
    question about one thing: it should not wait for a dozen reads it does not need. A series that cannot be read is simply absent."""
    from parallel import together
    off = W.tz_offset(tz_offset_minutes) if tz_offset_minutes is not None else (W.request_tz() or 0)
    today = W.local_now(datetime.now(timezone.utc), off).date()

    def sleep() -> dict[str, dict[date, float | None]]:
        nights = S.nightly(S.load_entries(db, uid, days + 2), {}, today)
        return {"sleep_hours": {date.fromisoformat(n["date"]): n["hours"] for n in nights}}

    def mood() -> dict[str, dict[date, float | None]]:
        return {"mood": ai._mood(Mind.per_day_moods(Mind.load_mood_entries(db, uid, days), off))}

    jobs = {"sleep_hours": sleep, "mood": mood,
            "activity_minutes": lambda: {"activity_minutes": _daily(db, uid, "activity", days, off, "duration", "sum")},
            "screen_hours": lambda: {"screen_hours": _daily(db, uid, "eyes", days, off, "screen_hours", "max")},
            "hydration_ml": lambda: {"hydration_ml": _daily(db, uid, "hydration", days, off, "volume", "sum")},
            "caffeine_drinks": lambda: {"caffeine_drinks": _drink_counts(db, uid, days, off, CAFFEINE)},
            "steps": lambda: {"steps": _daily(db, uid, "activity", days, off, "steps", "sum")},
            "calm_minutes": lambda: _calm_series(db, uid, W.local_now(datetime.now(timezone.utc), off), days)}

    def safe(job):
        def run():
            try:
                return job()
            except Exception:  # noqa: BLE001 - an unreadable series is absent, never an error for the others
                return {}
        return run

    wanted = [n for n in jobs if n in names]
    out: dict[str, dict[date, float | None]] = {}
    if wanted:
        for part in together(*[safe(jobs[n]) for n in wanted]):
            out.update(part)
    return {k: v for k, v in out.items() if v}, today


def load_series(db: Any, uid: str, days: int = 90, tz_offset_minutes: int | None = None) -> dict[str, dict[date, float | None]]:
    off = W.tz_offset(tz_offset_minutes) if tz_offset_minutes is not None else (W.request_tz() or 0)
    today = W.local_now(datetime.now(timezone.utc), off).date()
    out: dict[str, dict[date, float | None]] = {}
    try:
        nights = S.nightly(S.load_entries(db, uid, days + 2), {}, today)
        out["sleep_hours"] = {date.fromisoformat(n["date"]): n["hours"] for n in nights}
        out["sleep_quality"] = {date.fromisoformat(n["date"]): n["quality"] for n in nights if n.get("quality") is not None}
    except Exception:  # noqa: BLE001
        pass
    try:
        out["mood"] = ai._mood(Mind.per_day_moods(Mind.load_mood_entries(db, uid, days), off))
    except Exception:  # noqa: BLE001
        pass
    out["activity_minutes"] = _daily(db, uid, "activity", days, off, "duration", "sum")
    out["hydration_ml"] = _daily(db, uid, "hydration", days, off, "volume", "sum")
    out["caffeine_drinks"] = _drink_counts(db, uid, days, off, CAFFEINE)   # tea and coffee a day, on days a drink was logged
    out["alcohol_drinks"] = _drink_counts(db, uid, days, off, ALCOHOL)
    out["steps"] = _daily(db, uid, "activity", days, off, "steps", "sum")
    out["calories"] = _daily(db, uid, "nutrition", days, off, "calories", "sum")
    out["symptom_severity"] = _daily(db, uid, "symptoms", days, off, "severity", "max")
    out["resting_hr"] = _daily(db, uid, "vitals", days, off, "heart_rate", "mean")
    out["screen_hours"] = _daily(db, uid, "eyes", days, off, "screen_hours", "max")   # the longest the person logged that day
    out["eye_comfort"] = _daily(db, uid, "eyes", days, off, "comfort", "mean")           # 1 (very uncomfortable) to 5 (very comfortable)
    try:   # estimated phase per day (cycle logs + sleep-day details): 1 for luteal, 0 for any other known phase
        phases = {d: p["cycle_phase"] for d, p in S.load_details(db, uid).items() if p.get("cycle_phase")}
        out["luteal"] = {date.fromisoformat(d[:10]): 1.0 if str(p).lower() == "luteal" else 0.0 for d, p in phases.items()}
    except Exception:  # noqa: BLE001
        pass
    out.update(_orbit_series(db, uid, today, days))
    try:   # Quit support (only with the person's yes): urges per day and alcohol units, on days they checked in
        import quit as quit_support
        out.update(quit_support.daily_series(db, uid, today, days))
    except Exception:  # noqa: BLE001
        pass
    out.update(_calm_series(db, uid, W.local_now(datetime.now(timezone.utc), off), days))
    try:
        out.update(air_weather.series(db, uid, today, days, W.tz_offset(tz_offset_minutes) if tz_offset_minutes is not None else (W.request_tz() or 0)))
    except Exception:  # noqa: BLE001 - air and weather are optional; the other links still work
        pass
    return {k: v for k, v in out.items() if v}


def compute(db: Any, uid: str, days: int = 90, tz_offset_minutes: int | None = None, with_sources: bool = False,
            series: dict[str, dict[date, float | None]] | None = None) -> dict[str, Any]:
    """``series`` lets a caller that already read the logs (the daily inspector) reuse them instead of reading them twice."""
    result = ai.analyze(series if series is not None else load_series(db, uid, days, tz_offset_minutes))
    result["window_days"] = days
    # remember what was found (new / stronger / reversed / faded); never raises, writes only when a pattern changes
    result["notices"] = pattern_notices.save(db, uid, result)
    if with_sources:   # what the stored, verified health sources say about each link (best effort; may be empty)
        for item in result["insights"]:
            pid = rag_links.pair_id(*item["domains"])
            item["sources"] = rag_links.evidence_for_pair(pid) if pid else []
        result["with_sources"] = True
    with _lock:
        _cache[uid] = (time.monotonic(), result)
        if len(_cache) > 2000:   # bounded: drop the oldest quarter
            for k, _v in sorted(_cache.items(), key=lambda kv: kv[1][0])[:500]:
                _cache.pop(k, None)
    return result


def cached(uid: str) -> dict[str, Any] | None:
    with _lock:
        hit = _cache.get(uid)
    return hit[1] if hit and time.monotonic() - hit[0] < TTL_SECONDS else None


def get(db: Any, uid: str, days: int = 90, tz_offset_minutes: int | None = None, refresh: bool = False) -> dict[str, Any]:
    """For the API: the cached full result when fresh, otherwise compute it (with sources) now."""
    hit = cached(uid)
    if hit and not refresh and hit.get("with_sources") and hit.get("window_days") == days:
        return hit
    return compute(db, uid, days, tz_offset_minutes, with_sources=True)


def _bg(db: Any, uid: str, tz: int | None) -> None:
    try:
        compute(db, uid, 90, tz)
    except Exception:  # noqa: BLE001 - background warm-up only
        pass
    finally:
        with _lock:
            _running.discard(uid)


def chat_block(db: Any, uid: str, tz_offset_minutes: int | None = None) -> str:
    """Context text for the assistant. Cached result now; otherwise warm the cache in the background for the next message."""
    result = cached(uid)
    if result is None:
        with _lock:
            start = uid not in _running
            _running.add(uid)
        if start and not parallel.later(_bg, db, uid, tz_offset_minutes):
            with _lock:
                _running.discard(uid)
        return ""
    lines = ai.chat_lines(result)
    if not lines:
        return ""
    return ("\n\nPATTERNS IN THEIR OWN LOGS (statistical associations, not causes; mention at most one and only if relevant, "
            "say 'in your logs', never imply a diagnosis):\n" + "\n".join("- " + ln for ln in lines))
