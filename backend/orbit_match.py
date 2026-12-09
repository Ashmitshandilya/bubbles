"""Meaning-based matching for Orbit pattern cards: no model, no network, no new data.

The word-signal matcher in ``orbit_knowledge`` fits the phrases it was written from and misses most fresh wording (35% right-card-first on messages it had
not seen). This module reads a message the way a nearest-neighbour search does: it compares the message with every labelled example message, every
card signal and every card description, using two cheap views of the text, and ranks the cards by their closest example.

* **Word view**: the same normalised, stemmed, synonym-folded content words the signal matcher uses, weighted by how rare each word is (tf-idf).
* **Letter view**: three-letter pieces of each word, so "ladai", "ladaai" and "ladayi" still meet.
* **Negative examples**: ordinary messages with no card. A card must beat the closest of them by a margin, which is what keeps "my boyfriend gave me
  flowers" from drawing a conflict card.

The score of a card is its closest example, plus a small bonus when the word signals also fire. ``rank`` returns the cards that clear the bar, best first.

The examples live in ``data/orbit_examples.jsonl`` (one labelled message per line). The plan's version of this step used a 384-dimension embedding model;
that model's host was not reachable when this was built, so this is the same idea with local, deterministic parts. It runs in a few milliseconds and
leaves the "ask the model" path alone.
"""
from __future__ import annotations

import json
import math
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from typing import Any

import orbit_knowledge as ok

EXAMPLES = Path(__file__).resolve().parent / "data" / "orbit_examples.jsonl"

WORD_MIX = 0.5          # weight of the word view against the letter view
WORD_BONUS = 0.2        # added to a card's score when its own word signals also fire
BAR = 0.30              # a card needs at least this much similarity to its closest example...
MARGIN = 0.10           # ...and this much more than the closest ordinary (no card) message
NOTHING = None          # label of a negative example


def _grams(normalized: str) -> list[str]:
    out: list[str] = []
    for word in normalized.split():
        padded = f"^{word}$"
        out += [padded[i:i + 3] for i in range(len(padded) - 2)]
    return out


def _weights(tokens: list[str]) -> dict[str, float]:
    return {k: 1 + math.log(v) for k, v in Counter(tokens).items()}


def _unit(vec: dict[str, float]) -> dict[str, float]:
    norm = math.sqrt(sum(x * x for x in vec.values())) or 1.0
    return {k: x / norm for k, x in vec.items()}


def _dot(a: dict[str, float], b: dict[str, float]) -> float:
    if len(a) > len(b):
        a, b = b, a
    return sum(x * b.get(k, 0.0) for k, x in a.items())


@lru_cache(maxsize=1)
def _index() -> dict[str, Any]:
    docs: list[tuple[str | None, list[str], list[str]]] = []

    def add(card: str | None, text: str) -> None:
        norm = ok.normalize(text)
        docs.append((card, ok.stems(norm), _grams(norm)))

    for line in EXAMPLES.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        for card in row["cards"] or [NOTHING]:
            add(card, row["text"])
    for card in ok.cards():
        for signal in card["signals"]:
            add(card["id"], signal)
        add(card["id"], card["title"] + " " + card["what_it_is"])

    idfs: list[dict[str, float]] = []
    vectors: list[list[dict[str, float]]] = []
    for view in (1, 2):
        df: Counter[str] = Counter()
        for doc in docs:
            df.update(set(doc[view]))
        idf = {k: math.log((len(docs) + 1) / (n + 1)) + 1 for k, n in df.items()}
        idfs.append(idf)
        vectors.append([_unit({k: x * idf[k] for k, x in _weights(doc[view]).items()}) for doc in docs])
    return {"cards": [d[0] for d in docs], "idf": idfs, "vec": vectors, "unseen": math.log(len(docs) + 1) + 1}


def _query(tokens: list[str], idf: dict[str, float], unseen: float) -> dict[str, float]:
    return _unit({k: x * idf.get(k, unseen) for k, x in _weights(tokens).items()})


def scores(text: Any) -> tuple[dict[str, float], float]:
    """Every card's similarity to the message (its closest example), and the similarity of the closest ordinary message."""
    idx = _index()
    norm = ok.normalize(text)
    words = _query(ok.stems(norm), idx["idf"][0], idx["unseen"])
    letters = _query(_grams(norm), idx["idf"][1], idx["unseen"])
    best: dict[str, float] = defaultdict(float)
    nothing = 0.0
    for i, card in enumerate(idx["cards"]):
        sim = WORD_MIX * _dot(words, idx["vec"][0][i]) + (1 - WORD_MIX) * _dot(letters, idx["vec"][1][i])
        if card is NOTHING:
            nothing = max(nothing, sim)
        elif sim > best[card]:
            best[card] = sim
    return dict(best), nothing


def rank(text: Any, word_hits: dict[str, float] | None = None, limit: int = 2) -> list[tuple[str, float]]:
    """Cards worth offering for this message, best first, at most ``limit``: ``(card id, score)``. Empty when nothing clears the bar.
    ``word_hits`` maps a card id to what the word signals found (1 for a signal, 0.5 for a loose match); it only adds a small bonus."""
    if not ok.stems(ok.normalize(text)):
        return []
    sim, nothing = scores(text)
    hits = word_hits or {}
    ranked = sorted(((c, s + WORD_BONUS * min(1.0, hits.get(c, 0.0))) for c, s in sim.items()), key=lambda row: (-row[1], row[0]))
    if not ranked or ranked[0][1] < BAR or ranked[0][1] - nothing < MARGIN:
        return []
    return [row for row in ranked[: max(0, limit)] if row[1] >= BAR]
