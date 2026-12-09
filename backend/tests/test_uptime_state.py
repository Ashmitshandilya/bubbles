"""The status page's daily-look row: "ok" only after a recent finished look, otherwise a gap, never "down"."""
from datetime import datetime, timedelta, timezone

import uptime_state


def test_look_is_unknown_until_marked_and_then_ok_inside_window(monkeypatch):
    monkeypatch.setattr(uptime_state, "_last_look", None)
    now = datetime(2026, 12, 9, 12, tzinfo=timezone.utc)
    assert uptime_state.look_state(now) == "unknown"
    uptime_state.mark_look(now)
    assert uptime_state.look_state(now + timedelta(hours=25)) == "ok"
    assert uptime_state.look_state(now + timedelta(hours=27)) == "unknown"

