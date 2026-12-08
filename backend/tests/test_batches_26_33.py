from datetime import datetime, timezone, timedelta

from organ_intelligence import build_body_system_intelligence


def events():
    now=datetime.now(timezone.utc)
    return [
      {"id":"1","event_type":"sleep","created_at":(now-timedelta(days=1)).isoformat(),"extracted_data":{"hours":5}},
      {"id":"2","event_type":"hydration","created_at":(now-timedelta(days=2)).isoformat(),"extracted_data":{"water_ml":800}},
      {"id":"3","event_type":"smoking","created_at":now.isoformat(),"extracted_data":{"smoking":True}},
    ]


def test_body_system_intelligence_is_not_diagnosis():
    out=build_body_system_intelligence(events())
    assert out["total_systems"] > 0
    assert "diagnose" in out["interpretation"]


