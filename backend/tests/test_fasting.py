"""Fasting: labelled fast days, validation, the bundled 2027 calendar, and the safety line."""
from __future__ import annotations

import json
from datetime import date

import pytest

import fasting
import wellness_common as W


def test_one_day_and_range_are_labelled_as_their_own_days():
    fasts = [fasting.normalize({"kind": "day", "start": "2027-10-18", "type": "no_water_till_moonrise"}),
             fasting.normalize({"kind": "range", "start": "2027-04-07", "end": "2027-04-09", "type": "fruit_only"})]
    days = fasting.labelled_days(fasts, date(2027, 4, 6), date(2027, 4, 10))
    assert days == {"2027-04-07": "fruit_only", "2027-04-08": "fruit_only", "2027-04-09": "fruit_only"}
    assert fasting.labelled_days(fasts, date(2027, 10, 18), date(2027, 10, 18)) == {"2027-10-18": "no_water_till_moonrise"}


def test_weekly_fast_covers_each_of_its_weekdays_only():
    weekly = fasting.normalize({"kind": "weekly", "weekday": 0, "type": "no_food"})  # Monday
    days = fasting.labelled_days([weekly], date(2027, 1, 1), date(2027, 1, 14))  # Fri 1 Jan 2027 to Thu 14 Jan
    assert sorted(days) == ["2027-01-04", "2027-01-11"]
    assert set(days.values()) == {"no_food"}


def test_a_day_with_no_fast_is_absent_not_marked_healthy():
    fasts = [fasting.normalize({"kind": "day", "start": "2027-02-01", "type": "no_food"})]
    assert fasting.labelled_days(fasts, date(2027, 2, 2), date(2027, 2, 3)) == {}


@pytest.mark.parametrize("bad", [
    {"kind": "day", "start": "2027-02-01", "type": "water_only_forever"},
    {"kind": "range", "start": "2027-02-10", "end": "2027-02-01", "type": "no_food"},
    {"kind": "range", "start": "2027-01-01", "end": "2027-03-30", "type": "no_food"},
    {"kind": "weekly", "weekday": 9, "type": "no_food"},
    {"kind": "day", "start": "not a date", "type": "no_food"},
    "a string",
])
def test_bad_fasts_are_refused_with_a_plain_message(bad):
    with pytest.raises(W.InputError):
        fasting.normalize(bad)


def test_more_than_the_limit_is_refused():
    item = {"kind": "day", "start": "2027-02-01", "type": "no_food"}
    with pytest.raises(W.InputError):
        fasting.normalize_all([item] * (fasting.MAX_FASTS + 1))


def test_the_bundled_calendar_has_sources_and_is_only_a_suggestion():
    data = json.loads(fasting.CALENDAR_PATH.read_text(encoding="utf-8"))
    assert data["fasts"], "calendar is empty"
    for f in data["fasts"]:
        assert f["type"] in fasting.TYPES
        assert f["start"] <= f["end"]
        assert f["start"].startswith("2027-")
        assert len(f["sources"]) >= 2, f"{f['id']} needs two sources"
        assert all(s.startswith("https://") for s in f["sources"])
    assert "auto" not in json.dumps(data).lower().replace("automatically", "")


def test_safety_line_wording_is_fixed_and_has_no_encouragement():
    assert fasting.SAFETY_LINE == "Talk to your doctor before fasting, especially with the medicines or conditions you have logged."
    assert "should fast" not in fasting.SAFETY_LINE.lower()


class _Db:
    """Only what safety_flags reads: the eating screen document and no condition rows."""


def test_safety_flags_follow_logged_medicines_pregnancy_and_eating_screen(monkeypatch):
    monkeypatch.setattr(fasting.W, "load_condition_flags", lambda db, uid: {"diabetes": True, "pregnancy_hint": False})
    monkeypatch.setattr(fasting.doc_store, "get", lambda db, uid, kind, key: {"positive_until": "2027-03-01"} if kind == "eating_screen" else None)
    flags = fasting.safety_flags(_Db(), "u", date(2027, 2, 1))
    assert flags == {"diabetes": True, "pregnancy": False, "eating_concern": True}
    later = fasting.safety_flags(_Db(), "u", date(2027, 4, 1))
    assert later["eating_concern"] is False
