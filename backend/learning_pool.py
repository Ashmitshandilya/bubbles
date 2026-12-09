"""Learning across people (plan Phase L, layer 2), counts only.

The nightly inbox run pools how many people found each kind of item useful or dismissed it. A new person's interest in a kind then starts from
what most people found useful (a population prior) instead of a flat one, and their own answers take over as they arrive.

Privacy rules, enforced here and tested:

* Only counts leave a person's preferences. No text, no ids, no timestamps are kept in the pool.
* A kind is pooled only when at least ``MIN_PEOPLE`` people contributed to it. Smaller groups are dropped, so one person's answers can never
  be read back out of the pool.
* Each person contributes at most ``CAP_PER_PERSON`` counts to a kind, so one very active person cannot steer everyone else.
* The pool is rebuilt from the people the nightly run looked at, every run. A person who leaves (deleted, or inbox switched off) drops out by the
  next run.

The pool changes priority only. It never decides what is shown on its own: ``inbox_rank`` still needs the person's own answers to rank an item
above its evidence, and nothing here reads health values.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

MIN_PEOPLE = 20          # a kind is pooled only when at least this many people contributed
CAP_PER_PERSON = 10      # at most this many counts from one person for one kind
PRIOR_STRENGTH = 4.0     # how many imaginary answers the population prior is worth (a new person's own answers outweigh it after a few items)

_pool: dict[str, dict[str, int]] = {}


def build(people: Iterable[Mapping[str, Any]]) -> dict[str, dict[str, int]]:
    """Pooled useful and dismissed counts per kind, from each person's ``interest`` table. Kinds with fewer than MIN_PEOPLE contributors are left out."""
    totals: dict[str, list[int]] = {}
    contributors: dict[str, int] = {}
    for prefs in people:
        table = (prefs or {}).get("interest") or {}
        for key, counts in table.items():
            if not str(key).startswith("kind:"):
                continue
            useful = max(0, int((counts or {}).get("useful", 0)))
            dismissed = max(0, int((counts or {}).get("dismissed", 0)))
            total = useful + dismissed
            if total == 0:
                continue
            scale = min(1.0, CAP_PER_PERSON / total)
            t = totals.setdefault(key, [0, 0])
            t[0] += round(useful * scale)
            t[1] += round(dismissed * scale)
            contributors[key] = contributors.get(key, 0) + 1
    return {k: {"useful": u, "dismissed": d} for k, (u, d) in totals.items() if contributors[k] >= MIN_PEOPLE}


def refresh(people: Iterable[Mapping[str, Any]]) -> dict[str, dict[str, int]]:
    """Replace the pool with one built from these people (the nightly run calls this with the people it looked at)."""
    global _pool
    _pool = build(people)
    return _pool


def clear() -> None:
    global _pool
    _pool = {}


def prior(kind: str) -> tuple[float, float]:
    """The Beta prior (a, b) for a kind. With nothing pooled it is Beta(1, 1), the flat prior the inbox used before this phase."""
    counts = _pool.get(f"kind:{kind}")
    if not counts:
        return 1.0, 1.0
    u, d = counts["useful"], counts["dismissed"]
    mean = (u + 1) / (u + d + 2)
    return mean * PRIOR_STRENGTH, (1 - mean) * PRIOR_STRENGTH
