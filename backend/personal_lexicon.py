"""Personal words (plan Phase L, layer 1): a person's own name for something, learned only from their confirmations.

When a person confirms an event that came from their own word ("acidity", "BP low", "neend nahi aayi"), the mapping from their word to the
English meaning is kept in their own signed ``personal_lexicon`` document. A mapping is used only after two confirmations, and one "that's wrong"
removes it. Mappings are read by retrieval for that person only (``rag.hybrid_search`` via ``query_expand``), so they can improve their own
searches and nothing else.

Nothing here reads or writes health values, and nothing learned touches ``safety_engine``, Safe Harbor or any clinical wording.
"""
from __future__ import annotations

import re
from typing import Any

import doc_store

KIND = "personal_lexicon"
KEY = "words"
CONFIRMS_NEEDED = 2
MAX_TERMS = 60
MAX_PHRASE_WORDS = 4
MAX_MEANING_WORDS = 4
_WORD = re.compile(r"[\wऀ-ॿ]+")


def new() -> dict[str, Any]:
    return {"terms": {}}


def _clean_phrase(phrase: Any) -> str | None:
    words = _WORD.findall(" ".join(str(phrase or "").lower().split()))
    return " ".join(words) if 0 < len(words) <= MAX_PHRASE_WORDS else None


def _clean_meaning(meaning: Any) -> str | None:
    words = _WORD.findall(str(meaning or "").lower())
    return " ".join(words) if 0 < len(words) <= MAX_MEANING_WORDS else None


def clean(raw: Any) -> dict[str, Any]:
    """Only well-formed entries survive a read; anything else is dropped."""
    out = new()
    terms = raw.get("terms") if isinstance(raw, dict) else None
    if not isinstance(terms, dict):
        return out
    for phrase, entry in list(terms.items())[:MAX_TERMS]:
        if not isinstance(entry, dict):
            continue
        p, m = _clean_phrase(phrase), _clean_meaning(entry.get("meaning"))
        if p and m:
            out["terms"][p] = {"meaning": m, "confirms": max(0, min(CONFIRMS_NEEDED, int(entry.get("confirms", 0) or 0)))}
    return out


def observe_confirmed(model: dict[str, Any], phrase: Any, meaning: Any) -> bool:
    """The person confirmed an event that came from ``phrase`` meaning ``meaning``. Two matching confirmations make it active. True if changed."""
    p, m = _clean_phrase(phrase), _clean_meaning(meaning)
    if not p or not m:
        return False
    terms = model["terms"]
    entry = terms.get(p)
    if entry is None or entry["meaning"] != m:
        if entry is None and len(terms) >= MAX_TERMS:
            return False
        terms[p] = {"meaning": m, "confirms": 1}
        return True
    if entry["confirms"] >= CONFIRMS_NEEDED:
        return False
    entry["confirms"] += 1
    return True


def reject(model: dict[str, Any], phrase: Any) -> bool:
    """"That's wrong": the mapping is removed at once."""
    p = _clean_phrase(phrase)
    return bool(p) and model["terms"].pop(p, None) is not None


def active(model: dict[str, Any]) -> dict[str, str]:
    return {p: e["meaning"] for p, e in model["terms"].items() if e["confirms"] >= CONFIRMS_NEEDED}


def terms_for(query: str, mapping: dict[str, str]) -> list[list[str]]:
    """English meanings of the person's own words found in the query, as word lists (the shape ``query_expand`` uses)."""
    text = " " + " ".join(_WORD.findall(str(query or "").lower())) + " "
    out: list[list[str]] = []
    for phrase, meaning in sorted(mapping.items(), key=lambda kv: -len(kv[0])):
        if f" {phrase} " in text:
            text = text.replace(f" {phrase} ", " # ", 1)   # a matched span is used up: a shorter phrase inside it does not fire
            words = meaning.split()
            if words not in out:
                out.append(words)
    return out


def load(db: Any, uid: str) -> dict[str, Any]:
    try:
        return clean(doc_store.get(db, uid, KIND, KEY))
    except Exception:  # noqa: BLE001 - retrieval must still work without it
        return new()


def save(db: Any, uid: str, model: dict[str, Any]) -> None:
    doc_store.put(db, uid, KIND, KEY, model)
