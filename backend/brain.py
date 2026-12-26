"""Bubbles' own brain: decides when it can answer a message itself, and does.

``decide`` (pure) looks at a message that safety triage rated clear and returns the kind of local answer, or None to leave it to the model. ``respond``
builds the reply from the person's own data, a reviewed knowledge card, or the friend voice, in the person's own tone and length. The order of the
routes in chat_pipeline never changes: every safety route comes first and only a message with no safety concern ever reaches this module.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Iterable

import companion_voice
import data_answers
import knowledge_cards
import quit_talk
import safe_harbor
import why_today

ROUTES = ("own_data", "knowledge", "companion", "quit", "why")
DEFAULT_STYLE = {"tone": "gentle_warm", "length": "balanced", "language": "en"}


def decide(text: str, concepts: Iterable[str], *, mode: str = "talk", harbor_tier: int = 0, about_other: bool = False, relationship: bool = False) -> dict[str, Any] | None:
    """``{"route", "intent", "key", "detail"}`` or None. ``concepts`` are the symptom and feeling concepts found in the message (any assertion)."""
    if mode != "talk" or harbor_tier > 0 or about_other:
        return None
    language = safe_harbor.detect_language(text)
    if language == "hi":
        return None   # no reviewed Devanagari text yet: the model handles it, as before
    concepts = set(concepts)
    q = quit_talk.detect(text)   # an urge, a slip or porn: fixed, kind words and a link, never a model (Phase Q); safety already ran
    if q and not relationship:
        return {"route": "quit", "intent": q["intent"], "key": f"quit:{q['intent']}", "detail": q}
    c = data_answers.detect_cycle(text)   # "am I on my period?" names a period, so it is read before the concepts check
    if c:
        return {"route": "own_data", "intent": f"cycle.{c['kind']}", "key": f"own_data:cycle.{c['kind']}", "detail": c}
    one = data_answers.detect_log(text)   # "what's my weight?", "how many steps did I walk today?" (read before the movement questions)
    if one:
        intent = f"{one['topic']}.{one['kind']}"
        return {"route": "own_data", "intent": intent, "key": f"own_data:{intent}", "detail": one}
    feeling = why_today.detect(text)   # "why do I feel like this today?": today against their usual, from their own logs
    if feeling and not relationship:
        return {"route": "why", "intent": feeling, "key": f"why:{feeling}", "detail": {"feeling": feeling}}
    if not concepts:
        d = data_answers.detect(text)
        if d:
            intent = f"{d['topic']}.{d['kind']}"
            return {"route": "own_data", "intent": intent, "key": f"own_data:{intent}", "detail": d}
    card = knowledge_cards.match(text, concepts)
    if card:
        return {"route": "knowledge", "intent": card["id"], "key": f"knowledge:{card['id']}", "detail": {"card": card["id"]}}
    if not relationship:
        feeling = companion_voice.concept_of(text, concepts)
        if feeling:
            return {"route": "companion", "intent": feeling, "key": f"companion:{feeling}", "detail": {"concept": feeling}}
    return None


def style_for(db: Any, uid: str, now: datetime | None = None) -> dict[str, str]:
    """The person's own tone and reply length from the Person Model, when it is sure; the defaults otherwise. Never raises."""
    out = dict(DEFAULT_STYLE)
    try:
        import person_model as pm
        now = now or datetime.now(timezone.utc)
        model = pm.load(db, uid)
        for trait, field in (("tone", "tone"), ("reply_length", "length")):
            reading = pm.resolve(trait, model["traits"].get(trait), now)
            if reading and reading["used"] and reading["values"]:
                out[field] = reading["values"][0]
    except Exception:  # noqa: BLE001 - style is a nicety
        pass
    return out


def respond(db: Any, uid: str, brain: dict[str, Any], text: str, *, name: str | None = None) -> str:
    """The reply for a decided local route. Never raises: a failure here falls back to a calm line, never to a made-up answer."""
    try:
        language = "hi-latn" if safe_harbor.detect_language(text) == "hi-latn" else "en"
        style = style_for(db, uid)
        if brain["route"] == "quit":
            d = brain["detail"]
            return quit_talk.reply(d["intent"], d.get("habit"), seed=text, language=language)
        if brain["route"] == "own_data" and brain["detail"]["topic"] == "cycle":
            from calc_core import local_today
            from cycle_api import overview_for
            return data_answers.answer_cycle(brain["detail"]["kind"], overview_for(db, uid, local_today()))
        if brain["route"] == "own_data" and brain["detail"]["topic"] in ("weight", "steps"):
            return _one_figure(db, uid, brain["detail"])
        if brain["route"] == "why":
            import why_api
            return why_today.chat_text(why_api.answer(db, uid, brain["detail"]["feeling"]))
        if brain["route"] == "own_data":
            import association_loader
            topic = brain["detail"]["topic"]
            series, today = association_loader.load_some(db, uid, {data_answers.TOPICS[topic]["series"]})
            return data_answers.answer(brain["detail"], series, today, name=name, language=language, seed=text)
        if brain["route"] == "knowledge":
            card = next(c for c in knowledge_cards.cards() if c["id"] == brain["detail"]["card"])
            return knowledge_cards.reply(card, name=name, language=language, length=style["length"], seed=text)
        return companion_voice.reply(brain["detail"]["concept"], name=name, language=language, tone=style["tone"], length=style["length"], seed=text)
    except Exception:  # noqa: BLE001
        from logging_util import logger
        logger.warning(component="BRAIN", operation="respond", error=None, user_id=uid, fallback_action="calm_line")
        return "I couldn't pull that up just now. Ask me again in a moment?"


def _one_figure(db: Any, uid: str, detail: dict[str, Any]) -> str:
    """The latest weight or a day's steps, from the same list the tracker page shows."""
    import health_logs
    from calc_core import local_today

    today = local_today()
    if detail["topic"] == "weight":
        from fitness_api import eating_concern
        if eating_concern(db, uid, today):
            return data_answers.answer_weight_without_numbers()
        entries = health_logs.list_domain(db, "weight", health_logs.DOMAINS["weight"], uid, 365)["entries"]
        latest = next(((_entry_day(e), float(e["weight"])) for e in entries if e.get("weight") is not None), None)
        return data_answers.answer_weight(latest, today)
    steps: dict[date, float] = {}
    for e in health_logs.list_domain(db, "activity", health_logs.DOMAINS["activity"], uid, 3)["entries"]:
        if e.get("steps") is not None:
            steps[_entry_day(e)] = steps.get(_entry_day(e), 0) + float(e["steps"])
    return data_answers.answer_steps(detail["kind"], steps, today)


def _entry_day(entry: dict[str, Any]) -> date:
    """The person's own calendar day of a tracker entry (a plain date as it stands, a moment in their time zone)."""
    from calc_core import local_today

    when = str(entry.get("date") or "")
    return date.fromisoformat(when) if len(when) == 10 else local_today(now_utc=datetime.fromisoformat(when.replace("Z", "+00:00")))
