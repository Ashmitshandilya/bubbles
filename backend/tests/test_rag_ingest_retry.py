"""A failed ingest must leave nothing behind, or the same document can never be ingested again."""
from __future__ import annotations

import pytest

import rag
from fake_db import FakeDB


def test_a_failed_ingest_can_be_run_again(monkeypatch):
    db = FakeDB({})
    monkeypatch.setattr(rag, "_db", lambda: db)

    def broken(*a, **k):
        raise RuntimeError("embedding service down")

    monkeypatch.setattr(rag, "embed_text", broken)
    doc = dict(title="Iron", content="Iron helps carry oxygen in the blood.", source_name="test")
    with pytest.raises(RuntimeError):
        rag.ingest_document(**doc)
    monkeypatch.setattr(rag, "embed_text", lambda *a, **k: None)
    assert rag.ingest_document(**doc)["status"] == "ingested"
