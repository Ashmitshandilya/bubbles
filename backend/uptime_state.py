"""Two plain facts for /health and the status page: when the daily look last finished in this process.

The daily look (POST /internal/inspect/run) calls mark_look() after a successful batch. The mark lives in memory: a host
restart forgets it, and the status page then says "not confirmed" (a gap), never "down". No user data is kept here.
"""
from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone

LOOK_WINDOW = timedelta(hours=26)  # the daily look runs once a day; 26 h allows for a late run

_lock = threading.Lock()
_last_look: datetime | None = None


def mark_look(now: datetime | None = None) -> None:
    global _last_look
    with _lock:
        _last_look = now or datetime.now(timezone.utc)


def look_state(now: datetime | None = None) -> str:
    """"ok" when the daily look finished inside the window, otherwise "unknown" (never "down": a missing mark is a gap)."""
    now = now or datetime.now(timezone.utc)
    with _lock:
        last = _last_look
    return "ok" if last is not None and now - last <= LOOK_WINDOW else "unknown"
