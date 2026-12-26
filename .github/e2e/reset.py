"""TEMPORARY, removed before the pull request. Puts the preview person back to 'not yet asked' for Quit and Family, so the walk turns them on."""
import json
import os
import urllib.request

BASE = "http://127.0.0.1:8001"


def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Authorization": "Bearer preview", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.load(res)


# The demo person has a history but has never been through setup, so finish it first.
call("PUT", "/onboarding/answers", {"answers": {"preferred_name": "Riya", "birth_date": "1999-03-14", "body": "female", "language": "english", "main_goal": "sleep",
                                               "conditions_any": "no", "sleep_pattern": "seven_eight", "stress_level": "sometimes", "periods": "regular"}})
call("POST", "/onboarding/complete", {})
hashes = {p["id"]: p["text_hash"] for p in call("GET", "/consents")["purposes"]}
# The tray test types a day into chat and takes a chip back, so that person has saving from chat on.
if os.environ.get("PART") == "lanes":
    call("PUT", "/consents/health_memory_from_chat", {"granted": True, "source": "settings", "text_hash": hashes["health_memory_from_chat"]})
# Only the parts that turn Quit and Family on by hand start with them off; the others keep what the demo person already has.
if os.environ.get("PART") in ("rest", "lanes"):
    raise SystemExit(0)
for p in call("GET", "/family").get("people", []):
    call("DELETE", f"/family/people/{p['id']}")
call("DELETE", "/quit")
for purpose in ("family_care", "quit_support"):
    call("PUT", f"/consents/{purpose}", {"granted": False, "source": "settings", "text_hash": hashes[purpose]})
print("onboarding:", call("GET", "/onboarding/state").get("complete"))
