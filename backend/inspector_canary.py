"""The false-insight canary (plan, Phase A "Insights"): every night the daily look runs on 200 synthetic people with NOTHING planted, inside the production
code, and the share who would be told a link or a change is recorded. Any insight for them is false by construction, so this number is the daily look's
false-alarm rate on the code that is really deployed, with the settings really in force (a stricter link gate shows up here the next night).

The people are ``inspector_personas.noise``: generated, never real, three strengths of day-to-day carry-over (independent, a little, a lot). The seed changes
every day, so the canary does not keep passing on the same lucky people. The result is one technical event of two whole numbers (people, false) that the admin
console charts; the alert is a rate above ``LIMIT`` (5%). Nothing here reads a person's data or writes to a person's documents.

It costs about a minute of one core, so it runs in a daemon thread at most once a day (the cron calls ``maybe_run`` and does not wait).
"""
from __future__ import annotations

import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import inspector
import inspector_personas as P
import ops_telemetry

PEOPLE = 200
LIMIT = 0.05
LEVELS = (0.0, 0.3, 0.6)

_lock = threading.Lock()
_state: dict[str, Any] = {"day": None, "running": False}


def run(people: int = PEOPLE, *, seed: int = 0, gate: float | None = None, pause_s: float = 0.0) -> dict[str, int]:
    """Look over ``people`` synthetic people with nothing planted. Returns {"people", "false"}: how many were told an insight (a link or a change)."""
    per_level = -(-people // len(LEVELS))
    crowd = P.noise(seed, per_level, LEVELS)[:people]
    false = 0
    for person in crowd:
        cands, _chosen = P.run(person, gate=gate)
        false += any(c["kind"] == "insight" for c in cands)
        if pause_s:
            time.sleep(pause_s)   # let the web requests of the same process through between people
    return {"people": len(crowd), "false": false}


def _today_seed(now: datetime) -> int:
    return now.toordinal()


def _done_today(now: datetime) -> bool:
    rows, _capped, _source = ops_telemetry.stored_events(now - timedelta(hours=20), ["inspector"])
    return any((e.get("data") or {}).get("event") == "canary" for e in rows)


def _job(now: datetime) -> None:
    try:
        got = run(seed=_today_seed(now), pause_s=0.01, gate=inspector.link_gate_t())
        ops_telemetry.record("inspector", event="canary", canary_people=got["people"], canary_false=got["false"])
    except Exception:  # noqa: BLE001 - the canary must never hurt the cron call that started it; a missing result is itself visible in the console
        ops_telemetry.record("error", category="inspector", component="canary", severity="warning")
    finally:
        with _lock:
            _state["running"] = False


def maybe_run(now: datetime | None = None, *, wait: bool = False) -> bool:
    """Start tonight's canary unless it already ran (in this process today, or in the stored events of the last 20 hours). Returns whether it started."""
    now = now or datetime.now(timezone.utc)
    day = now.date().isoformat()
    with _lock:
        if _state["running"] or _state["day"] == day:
            return False
        _state.update(running=True, day=day)
    try:
        if _done_today(now):
            with _lock:
                _state["running"] = False
            return False
    except Exception:  # noqa: BLE001
        pass
    if wait:
        _job(now)
    else:
        threading.Thread(target=_job, args=(now,), daemon=True).start()
    return True


def reset_for_tests() -> None:
    with _lock:
        _state.update(day=None, running=False)
