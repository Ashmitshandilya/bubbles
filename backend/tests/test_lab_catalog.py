"""The lab report reader's list of tests (lab_catalog.py), its route, and the one-sided printed ranges the Labs path now keeps."""
import json
import os
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

import lab_catalog as lc
from test_health_logs import H, make_client

FIXTURE = Path(__file__).resolve().parents[2] / "frontend" / "app" / "labs" / "catalog.fixture.json"
FORBIDDEN_WORDS = ("normal", "abnormal", "healthy", "optimal", "ideal", "deficien", "diagnos")


def test_the_catalog_has_about_sixty_tests_with_unique_ids_and_sane_bounds():
    ids = [t["id"] for t in lc.TESTS]
    assert len(ids) == len(set(ids)) and 55 <= len(ids) <= 80
    for t in lc.TESTS:
        low, high = t["bounds"]
        assert 0 <= low < high, t["id"]
        assert t["name"] and t["group"] and t["aliases"] is not None


def test_every_unit_a_test_uses_resolves_to_itself():
    aliases = lc.catalog()["unit_aliases"]
    for t in lc.TESTS:
        for unit in [t["unit"], *t["convert"]]:
            if unit:
                assert aliases.get(lc.norm_unit(unit)) == unit, (t["id"], unit)


def test_conversions_are_exact_facts_not_guesses():
    """A few anchors anyone can check by hand: glucose 5.5 mmol/L is 99 mg/dL; cholesterol 5.2 mmol/L is 201 mg/dL; HbA1c 48 mmol/mol is 6.5%."""
    def to_usual(test_id, unit, value):
        factor, offset = lc.BY_ID[test_id]["convert"][unit]
        return value * factor + offset
    assert round(to_usual("fbs", "mmol/L", 5.5)) == 99
    assert round(to_usual("chol", "mmol/L", 5.2)) == 201
    assert round(to_usual("tg", "mmol/L", 1.7)) == 151
    assert round(to_usual("hba1c", "mmol/mol", 48), 1) == 6.5
    assert round(to_usual("creat", "µmol/L", 88), 2) == 0.99
    assert round(to_usual("plt", "lakhs/cumm", 2.5)) == 250


def test_nothing_in_the_catalog_judges_a_result():
    text = json.dumps(lc.catalog()).lower()
    assert not [w for w in FORBIDDEN_WORDS if w in text]


def test_the_browser_fixture_matches_the_server_catalog():
    fresh = json.dumps(lc.catalog(), separators=(",", ":"), sort_keys=True, ensure_ascii=False)
    if os.environ.get("UPDATE_FIXTURE") == "1" or not FIXTURE.exists():
        FIXTURE.write_text(fresh + "\n", encoding="utf-8")
    assert FIXTURE.read_text(encoding="utf-8").strip() == fresh.strip(), "run: UPDATE_FIXTURE=1 python -m pytest tests/test_lab_catalog.py -k fixture"


def test_the_route_needs_a_signed_in_person_and_returns_the_catalog():
    def get_user(authorization):
        if authorization != "Bearer t":
            raise PermissionError("no")
        return SimpleNamespace(id="u")

    app = FastAPI()
    app.include_router(lc.build_router(get_user))
    client = TestClient(app, raise_server_exceptions=False)
    assert client.get("/labs/catalog").status_code == 500    # the real get_user raises HTTP 401; here any refusal stops the request
    body = client.get("/labs/catalog", headers=H).json()
    assert body["status"] == "success" and body["version"] == lc.VERSION and len(body["tests"]) == len(lc.TESTS)


# --- the printed range is kept as printed, also when only one end is printed ---------------------------------------------------

def test_a_one_sided_printed_range_is_kept_and_read_back():
    client, db = make_client()
    client.post("/health/labs", json={"test_name": "HbA1c", "value": "5.4", "unit": "%", "reference_range": "< 5.7", "test_date": "2026-11-02"}, headers=H)
    client.post("/health/labs", json={"test_name": "HDL cholesterol", "value": "48", "unit": "mg/dL", "reference_range": ">= 40", "test_date": "2026-11-02"}, headers=H)
    client.post("/health/labs", json={"test_name": "TSH", "value": "2.4", "unit": "µIU/mL", "reference_range": "0.4-4.0", "test_date": "2026-11-02"}, headers=H)
    rows = {r["test_name"]: r for r in db.rows["lab_results"]}
    assert rows["HbA1c"]["reference_max"] == 5.7 and "reference_min" not in rows["HbA1c"] and "Reference:" not in (rows["HbA1c"].get("notes") or "")
    assert rows["HDL cholesterol"]["reference_min"] == 40 and "reference_max" not in rows["HDL cholesterol"]
    ranges = {e["test_name"]: e["reference_range"] for e in client.get("/health/labs", headers=H).json()["entries"]}
    assert ranges == {"HbA1c": "<5.7", "HDL cholesterol": ">40", "TSH": "0.4-4"}


def test_a_range_that_is_neither_kept_as_a_note_exactly_as_typed():
    client, db = make_client()
    client.post("/health/labs", json={"test_name": "Ferritin", "value": "30", "unit": "ng/mL", "reference_range": "Male 30 to 400, female 13 to 150", "test_date": "2026-11-02"}, headers=H)
    row = db.rows["lab_results"][0]
    assert "reference_min" not in row and "Reference: Male 30 to 400, female 13 to 150" in row["notes"]
