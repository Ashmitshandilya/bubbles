"""Rich reply blocks (Renovation 2, Phase 5): small things under a reply that the server builds from the database, never from model text.

A block is a plain dict with a ``type``: ``chart`` (a few days of one series the reply is about), ``save`` (a chip for an event still waiting for the
person's yes), ``link`` (to the area the reply is about) and ``sure`` (one calm line on how much the reply stands on). The model may not suggest or fill
one: the reply text only helps pick which series a question is about. Missing days stay ``None`` in a chart, never 0. Old messages have no blocks and
render as before; an app that does not know a type shows nothing for it. Safety, Safe Harbor, consent and Heart-to-heart replies never carry blocks.
"""
from __future__ import annotations

import re
from datetime import timedelta
from typing import Any

import chat_answers

#: route kinds whose replies may carry blocks (the person's own question about their own data, or a plain model answer)
BLOCK_ROUTES = frozenset({"ai", "own_data"})
CHART_DAYS = 7
MIN_POINTS = 3          # fewer logged days than this is a gap, not a chart

#: series -> (loader name, label, unit, area link, words in a question)
SERIES: dict[str, dict[str, Any]] = {
    "sleep": {"load": "sleep_hours", "label": "Sleep", "unit": "h", "href": "/sleep", "area": "Sleep",
              "words": r"\b(?:sleep|slept|sleeping|insomnia|bedtime|neend|so\s+nahi|sone)\b"},
    "mood": {"load": "mood", "label": "Mood", "unit": "of 5", "href": "/mood", "area": "Mood",
             "words": r"\b(?:mood|moods|feeling\s+(?:low|down|off)|mann|udaas)\b"},
    "hydration": {"load": "hydration_ml", "label": "Water", "unit": "ml", "href": "/hydration", "area": "Water",
                  "words": r"\b(?:water|hydrat\w*|drink(?:ing)?\s+enough|paani|pani)\b"},
    "activity": {"load": "activity_minutes", "label": "Active minutes", "unit": "min", "href": "/activity", "area": "Activity",
                 "words": r"\b(?:exercise|workout|walk(?:ing|ed)?|steps|active|activity|gym|run(?:ning)?)\b"},
}
_RX = {name: re.compile(spec["words"], re.I) for name, spec in SERIES.items()}


def series_asked(user_message: str, reply: str = "") -> str | None:
    """The one series a question is about: the first named in the person's message, else (only if they named none) in the reply. None when unclear."""
    asked = sorted((m.start(), name) for name, rx in _RX.items() for m in [rx.search(user_message or "")] if m)
    if asked:
        return asked[0][1]
    named = {name for name, rx in _RX.items() if rx.search(reply or "")}
    return next(iter(named)) if len(named) == 1 else None


def _chart(loaded: dict, today: Any, name: str) -> dict[str, Any] | None:
    spec = SERIES[name]
    values = loaded.get(spec["load"]) or {}
    days = [today - timedelta(days=i) for i in range(CHART_DAYS - 1, -1, -1)]
    points = [{"date": d.isoformat(), "value": (round(float(values[d]), 1) if isinstance(values.get(d), (int, float)) else None)} for d in days]
    logged = sum(1 for p in points if p["value"] is not None)
    if logged < MIN_POINTS:
        return None
    return {"type": "chart", "series": name, "label": spec["label"], "unit": spec["unit"], "days": CHART_DAYS, "logged": logged, "points": points}


def sure_line(chart: dict | None, evidence_count: int, asked_series: str | None) -> dict[str, str] | None:
    """How much the reply stands on, in words. A number appears only as a count of the person's own logged days, read from the chart."""
    if chart:
        n = chart["logged"]
        level = "good" if n >= 6 else "some"
        return {"type": "sure", "level": level, "text": f"Based on {n} of the last {chart['days']} days you logged."}
    if asked_series:
        return {"type": "sure", "level": "low", "text": "I don't have enough logged days to see a pattern yet, so this is general."}
    if evidence_count:
        return {"type": "sure", "level": "some", "text": "General information from published sources, not about you."}
    return None


def build(db: Any, user_id: str, *, route: str, safety_level: str, harbor_tier: int, consent_required: bool, user_message: str, reply: str,
          pending_events: list[dict[str, Any]], evidence_count: int, loader: Any = None, tz_offset_minutes: int | None = None) -> list[dict[str, Any]]:
    """The blocks for one finished reply, at most four. Never raises: a block that cannot be built is left out."""
    try:
        if route == "delete_data":
            return [dict(chat_answers.DELETE_LINK)]   # "delete all my data": the one place where it can be done
        if route not in BLOCK_ROUTES or safety_level == "RED" or harbor_tier or consent_required:
            return []
        blocks: list[dict[str, Any]] = []
        name = series_asked(user_message, reply)
        chart = None
        if name:
            if loader is None:
                import association_loader
                loader = association_loader.load_some
            loaded, today = loader(db, user_id, {SERIES[name]["load"]}, 10, tz_offset_minutes)
            chart = _chart(loaded, today, name)
            if chart:
                blocks.append(chart)
        for event in pending_events[:2]:
            if event.get("id"):
                label = str(event.get("summary") or "").strip()[:80]
                blocks.append({"type": "save", "event_id": str(event["id"]), "label": label or "this entry"})
        if name:
            blocks.append({"type": "link", "label": f"Open {SERIES[name]['area']}", "href": SERIES[name]["href"]})
        line = sure_line(chart, evidence_count, name) if route == "ai" else None
        if line:
            blocks.append(line)
        return blocks[:4]
    except Exception:  # noqa: BLE001 - blocks are an extra; the reply never depends on them
        return []


_KEEP = {"chart": ("series", "label", "unit", "days", "logged", "points"), "save": ("event_id", "label"), "link": ("label", "href"), "sure": ("level", "text")}


def stored(meta: Any) -> list[dict[str, Any]]:
    """The blocks saved with a reply, cut down to the known types and fields (a reload shows what was shown; anything odd is dropped)."""
    raw = meta.get("blocks") if isinstance(meta, dict) else None
    if not isinstance(raw, list):
        return []
    return [{"type": b["type"], **{k: b[k] for k in _KEEP[b["type"]] if k in b}} for b in raw[:4] if isinstance(b, dict) and b.get("type") in _KEEP]
