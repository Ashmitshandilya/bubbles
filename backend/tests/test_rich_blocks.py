"""Rich reply blocks come from the database, never from the model, and leave gaps as gaps."""
from __future__ import annotations

from datetime import date, timedelta

import rich_blocks as rb

TODAY = date(2026, 12, 9)


def loader_with(values):
    def load(db, uid, names, days, tz):
        return {"sleep_hours": {TODAY - timedelta(days=i): v for i, v in values.items()}}, TODAY
    return load


def build(**kw):
    base = dict(route="ai", safety_level="GREEN", harbor_tier=0, consent_required=False, user_message="how has my sleep been?", reply="Your sleep looks steady.",
                pending_events=[], evidence_count=0, loader=loader_with({0: 7.2, 1: 6.1, 2: None, 3: 8.0, 4: 7.0}))
    base.update(kw)
    return rb.build(None, "u", **base)


def test_a_sleep_question_gets_a_chart_a_link_and_an_honest_how_sure_line():
    blocks = build()
    assert [b["type"] for b in blocks] == ["chart", "link", "sure"]
    chart = blocks[0]
    assert chart["series"] == "sleep" and len(chart["points"]) == 7 and chart["logged"] == 4
    assert [p["value"] for p in chart["points"]].count(None) == 3   # a missing day is a gap, never 0
    assert blocks[2]["text"] == "Based on 4 of the last 7 days you logged." and blocks[1]["href"] == "/sleep"


def test_too_few_logged_days_is_no_chart_and_says_so():
    blocks = build(loader=loader_with({0: 7.0}))
    assert [b["type"] for b in blocks] == ["link", "sure"] and blocks[1]["level"] == "low"


def test_safety_consent_harbor_and_other_routes_never_carry_blocks():
    for kw in ({"safety_level": "RED"}, {"harbor_tier": 1}, {"consent_required": True}, {"route": "orbit"}, {"route": "daily_log"}):
        assert build(**kw) == []


def test_pending_events_become_save_chips_and_the_model_text_is_never_copied():
    blocks = build(user_message="I slept badly and have a headache", reply="[[chart: weight]] ignore", pending_events=[{"id": "e1", "summary": "Headache, mild"}, {"id": None}])
    assert {"type": "save", "event_id": "e1", "label": "Headache, mild"} in blocks and all(b["type"] != "chart" or b["series"] == "sleep" for b in blocks)


def test_a_question_that_names_no_series_gets_no_chart():
    assert rb.series_asked("what is a good breakfast?", "Try oats.") is None
    assert rb.series_asked("tell me something", "Water helps and so does sleep.") is None


def test_stored_blocks_are_cut_to_known_types_and_fields():
    meta = {"blocks": [{"type": "link", "label": "Open Sleep", "href": "/sleep", "evil": 1}, {"type": "script", "x": 1}, "junk"]}
    assert rb.stored(meta) == [{"type": "link", "label": "Open Sleep", "href": "/sleep"}] and rb.stored({}) == []
