"""Percentage feature flags for things that ship dark or are rolled out slowly (plan, Phase A).

A flag is a name in ``FLAGS`` and a percent from 0 to 100 set in the admin console (``flag.<name>`` in ``admin_settings``). A person is in or out
by a stable hash of the flag name and their id, so the same person gets the same answer every time, a raise from 10% to 20% only adds people, and
nobody is picked on any health data. The answer is read from memory: no database call, and any problem means "on" for a flag that has already
shipped (everyone keeps what they had).
"""
from __future__ import annotations

import hashlib

# name -> (what it switches, in plain words). A new flag is one line here, one call to ``enabled`` where the feature starts, and a test.
FLAGS: dict[str, str] = {
    "inbox_for_you": "The \"For you\" section on Today and the daily look behind it",
    "inbox_push": "The one phone notification from the daily look",
}


def bucket(name: str, uid: str) -> int:
    """0 to 99, the same for the same flag and person every time."""
    return int(hashlib.sha256(f"{name}:{uid}".encode()).hexdigest()[:8], 16) % 100


def percent(name: str) -> int:
    import admin_settings
    try:
        value = admin_settings.get(f"flag.{name}")
        return int(value) if isinstance(value, int) and not isinstance(value, bool) else 100
    except Exception:  # noqa: BLE001 - a flag that cannot be read leaves things as they were
        return 100


def enabled(name: str, uid: str) -> bool:
    share = percent(name)
    return share >= 100 or (share > 0 and bucket(name, str(uid)) < share)
