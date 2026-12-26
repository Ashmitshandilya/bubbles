"""TEMPORARY, removed before the pull request. Puts the preview person back to 'not yet asked' for Quit and Family, so the walk turns them on."""
import json
import urllib.request

BASE = "http://127.0.0.1:8001"


def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Authorization": "Bearer preview", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.load(res)


for p in call("GET", "/family").get("people", []):
    call("DELETE", f"/family/people/{p['id']}")
call("DELETE", "/quit")
hashes = {p["id"]: p["text_hash"] for p in call("GET", "/consents")["purposes"]}
for purpose in ("family_care", "quit_support"):
    call("PUT", f"/consents/{purpose}", {"granted": False, "source": "settings", "text_hash": hashes[purpose]})
print("onboarding:", call("GET", "/onboarding/state").get("complete"))
