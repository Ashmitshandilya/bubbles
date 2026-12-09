"""The evidence pages at /learn (renovation plan, Phase N): which pages exist, whether each one's sources are in the evidence store, and
whether the owner has marked it reviewed.

The words of each page live in ``frontend/app/learn/pages.json`` and are written only from the source pages they cite. This module keeps
the slugs and the source addresses (``data/learn_pages.json``; the Render deploy holds only ``backend/``) and a test holds the two files
together. A page may be marked reviewed in the admin console only when every source it cites is in the evidence store as a global document, so
no page goes public on a source Bubbles has not ingested.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import launch_kit

_FILE = Path(__file__).parent / "data" / "learn_pages.json"


@lru_cache(maxsize=1)
def pages() -> list[dict[str, Any]]:
    return json.loads(_FILE.read_text(encoding="utf-8"))


def slugs() -> tuple[str, ...]:
    return tuple(p["slug"] for p in pages())


def sources_in_store(db: Any) -> dict[str, bool | None]:
    """{source url: True/False}, or None for every url when the store cannot be read (unknown is never shown as yes)."""
    urls = sorted({u for p in pages() for u in p["urls"]})
    try:
        rows = db.table("rag_documents").select("source_url").eq("scope", "global").in_("source_url", urls).limit(1000).execute().data or []
    except Exception:  # noqa: BLE001
        return {u: None for u in urls}
    found = {str(r.get("source_url")) for r in rows}
    return {u: u in found for u in urls}


def admin_view(db: Any) -> list[dict[str, Any]]:
    reviewed = set(launch_kit.reviewed_slugs(db))
    store = sources_in_store(db)
    return [{"slug": p["slug"], "title": p["title"], "reviewed": p["slug"] in reviewed,
             "sources": [{"url": u, "in_store": store.get(u)} for u in p["urls"]],
             "can_review": all(store.get(u) is True for u in p["urls"])} for p in pages()]


def can_review(db: Any, slug: str) -> bool:
    return any(v["slug"] == slug and v["can_review"] for v in admin_view(db))
