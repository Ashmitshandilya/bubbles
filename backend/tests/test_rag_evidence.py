"""Phase E: the evidence reading list (rag_evidence_manifest.json), its link pairs, lay terms and eval cases.

Pure checks: no network, no database. The live recall numbers come from eval_retrieval.py after the owner's ingest.
"""
import json
import re
from pathlib import Path

import pytest

import query_expand as qe
import rag_links as rl
import rag_nutrient_ingest as ING

BACKEND = Path(__file__).resolve().parents[1]
MANIFEST = ING.load_manifest(BACKEND / "rag_evidence_manifest.json")
TITLES = [e["title"] for e in MANIFEST["entries"]]
CASES = [json.loads(line) for line in (BACKEND / "tests" / "eval" / "retrieval_cases.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
NEW_CASES = [c for c in CASES if re.fullmatch(r"E\d{2}", c["id"])]


def test_evidence_manifest_passes_the_same_checks_as_the_nutrient_list():
    assert ING.validate(MANIFEST) == []


def test_every_entry_is_global_and_from_an_allowed_source():
    for e in MANIFEST["entries"]:
        assert e["fetch"] == "auto" and "batch:evidence-v1" in e["topic_tags"], e["id"]


@pytest.mark.parametrize("case", NEW_CASES, ids=lambda c: c["id"])
def test_new_eval_case_has_a_reading_list_title_to_find(case):
    assert any(re.search(case["expect_title_regex"], t, re.I) for t in TITLES), case


@pytest.mark.parametrize("pid", ["air-cough", "cycle-hotflush"])
def test_new_link_pairs_point_at_titles_on_the_list(pid):
    for prefix in rl.LINK_DOCS[pid]:
        assert any(t.startswith(prefix) for t in TITLES), (pid, prefix)


def test_new_link_pairs_are_detected_from_plain_questions():
    assert rl.detect("does air pollution make my cough worse") == ["air-cough"]
    assert "cycle-hotflush" in rl.detect("menopause hot flushes and sleep")


@pytest.mark.parametrize("query,term", [
    ("hot flashes at night", "menopause"),
    ("pradushan se khansi", "air pollution"),
    ("sharab aur neend", "alcohol"),
    ("roza mein kya khana", "fasting"),
    ("beedi chhodna", "tobacco"),
])
def test_lay_and_hinglish_terms_add_the_english_word(query, term):
    assert term in qe.expand(query)
