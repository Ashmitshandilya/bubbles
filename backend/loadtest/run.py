"""Closed-loop load test with httpx (Locust is not installed and adds a dependency). Each virtual user does one thing, waits a think time,
and does the next, the way the app is used. Only talks to a local server; refuses any other host.

    python loadtest/server.py                                         # terminal 1
    python loadtest/run.py --users 1 10 50 --seconds 30               # terminal 2
    python loadtest/run.py --users 10000 --tokens 10000 --think 30 --ramp 60 --seconds 120
    python loadtest/run.py --smoke                                    # about 10 s, exits 1 on any error

Exit is 1 when a smoke run has an error, or when any urgent message was answered without its urgent copy.
"""
import argparse
import asyncio
import collections
import random
import statistics
import time
from urllib.parse import urlparse

import httpx

# (share of actions, method, path, body). The shares follow what the web app sends: mostly reads, some logging and chat.
ACTIONS = [
    (26, "GET", "/today?days=14", None),
    (8, "GET", "/me/inbox", None),
    (6, "GET", "/experience", None),
    (10, "GET", "/health/summary", None),
    (6, "GET", "/wellness/associations", None),
    (5, "POST", "/patterns/analyze", {"days": 30}),
    (6, "GET", "/chat/history", None),
    (10, "POST", "/health/hydration", {"volume": 250, "type": "water"}),
    (5, "POST", "/chat/stream", {"message": "hi"}),                                                  # answered without a model
    (14, "POST", "/chat/stream", {"message": "I have had a mild headache since morning, what could help?"}),        # reaches the model (stub)
    (3, "POST", "/chat", {"message": "I have crushing chest pain and I can not breathe"}),             # RED: fixed copy, never a model
]
FIRST = ("GET", "/health", None), ("GET", "/experience", None), ("GET", "/today?days=14", None)

# The Android app: Today asks for the patterns beside it, Track asks for every tracker at once, and chat is the plain POST. It does not poll.
TRACKERS = ("sleep", "mood", "activity", "hydration", "nutrition", "weight", "vitals", "symptoms", "medications", "conditions", "allergies",
            "cycle", "labs", "reports", "visits", "eyes")
ANDROID_ACTIONS = [
    (35, "GET", "/today?days=14", None),
    (15, "TRACK", "", None),
    (10, "GET", "/chat/latest?limit=100", None),
    (20, "POST", "/chat", {"message": "I have had a mild headache since morning, what could help?"}),
    (17, "POST", "/health/hydration", {"volume": 250, "type": "water"}),
    (3, "POST", "/chat", {"message": "I have crushing chest pain and I can not breathe"}),
]
ANDROID_FIRST = ("GET", "/today?days=14", None), ("GET", "/wellness/associations", None)


class Stats:
    def __init__(self):
        self.ms = collections.defaultdict(list)
        self.failed = collections.Counter()
        self.busy = collections.Counter()   # told at once to try again (a full server), counted apart from errors
        self.health = []      # (ms, ok): one probe a second, what the host's health check would see
        self.unsafe = 0       # urgent messages that came back 200 without urgent copy


def urgent_copy_missing(response) -> bool:
    return (response.json().get("safety") or {}).get("level") != "RED"


async def call(client, stats, token, method, path, body):
    started = time.perf_counter()
    try:
        r = await client.request(method, path, json=body, headers={"Authorization": f"Bearer {token}"})
    except httpx.HTTPError as error:
        stats.failed[type(error).__name__] += 1
        return
    name = f"{method} {path.split('?')[0]}"
    if path.startswith("/health/") and method == "GET" and path.endswith("days=30"):
        name = "GET /health/{tracker}"
    if body and "message" in body:
        name += " urgent" if "chest" in body["message"] else " hi" if body["message"] == "hi" else " ai"
    stats.ms[name].append((time.perf_counter() - started) * 1000)
    if r.status_code == 429 and '"busy"' in r.text:
        stats.busy[name] += 1
    elif r.status_code >= 400 or (path == "/chat/stream" and "event: done" not in r.text):
        stats.failed[f"HTTP {r.status_code} {name}"] += 1
    elif name.endswith("urgent") and urgent_copy_missing(r):
        stats.unsafe += 1


async def user(n, client, stats, stop, a):
    token = f"lt-{n % a.tokens}" if a.tokens else "preview"
    phone = random.random() < a.android
    actions, first = (ANDROID_ACTIONS, ANDROID_FIRST) if phone else (ACTIONS, FIRST)
    weights = [x[0] for x in actions]
    await asyncio.sleep(random.uniform(0, a.ramp))
    for step in first:
        await call(client, stats, token, *step)
    while time.monotonic() < stop:
        pause = random.expovariate(1 / a.think) if a.think else 0
        await asyncio.sleep(min(pause, max(0.0, stop - time.monotonic())))   # never sleeps past the end of the run
        if time.monotonic() >= stop:
            break
        _, method, path, body = random.choices(actions, weights)[0]
        if method == "TRACK":
            await asyncio.gather(*(call(client, stats, token, "GET", f"/health/{slug}?days=30", None) for slug in TRACKERS))
        else:
            await call(client, stats, token, method, path, body)


async def probe(client, stats, stop):
    while time.monotonic() < stop:
        started = time.perf_counter()
        try:
            ok = (await client.get("/health", timeout=10)).status_code == 200
        except httpx.HTTPError:
            ok = False
        stats.health.append(((time.perf_counter() - started) * 1000, ok))
        await asyncio.sleep(1)


def pct(values, q):
    return statistics.quantiles(values, n=100)[q - 1] if len(values) > 1 else (values[0] if values else 0)


async def level(users, a):
    stats = Stats()
    # httpx slows down badly with one very large pool, so people are spread over several clients
    clients = [httpx.AsyncClient(base_url=a.base, timeout=a.timeout, limits=httpx.Limits(max_connections=150, max_keepalive_connections=150))
               for _ in range(max(1, users // 100))]
    started = time.monotonic()
    stop = started + a.ramp + a.seconds
    async with httpx.AsyncClient(base_url=a.base) as health:
        await asyncio.gather(probe(health, stats, stop), *(user(n, clients[n % len(clients)], stats, stop, a) for n in range(users)))
    took = time.monotonic() - started
    for c in clients:
        await c.aclose()
    every = [v for values in stats.ms.values() for v in values]
    failed, busy = sum(stats.failed.values()), sum(stats.busy.values())
    total = len(every) + sum(count for kind, count in stats.failed.items() if not kind.startswith("HTTP "))
    print(f"users={users} requests={total} rps={total / took:.1f} p50={pct(every, 50):.0f}ms p95={pct(every, 95):.0f}ms "
          f"p99={pct(every, 99):.0f}ms errors={100 * failed / max(1, total):.1f}% told_to_retry={100 * busy / max(1, total):.1f}%")
    health_ms = [h[0] for h in stats.health]
    print(f"   health probe: p50={pct(health_ms, 50):.0f}ms p95={pct(health_ms, 95):.0f}ms failed={sum(not h[1] for h in stats.health)}/{len(stats.health)}")
    for name in sorted(stats.ms):
        m = stats.ms[name]
        print(f"   {name:34} n={len(m):6} p50={pct(m, 50):7.0f}ms p95={pct(m, 95):7.0f}ms")
    for name, count in stats.busy.most_common(3):
        print(f"   told to retry: {name}: {count}")
    for kind, count in stats.failed.most_common(8):
        print(f"   failed: {kind}: {count}")
    if stats.unsafe:
        print(f"   UNSAFE: {stats.unsafe} urgent messages answered without urgent copy")
    return failed + busy, stats.unsafe


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8001")
    ap.add_argument("--users", type=int, nargs="+", default=[1, 10, 50])
    ap.add_argument("--seconds", type=int, default=30)
    ap.add_argument("--think", type=float, default=0.2, help="average seconds between one person's actions")
    ap.add_argument("--ramp", type=float, default=0, help="people arrive over this many seconds")
    ap.add_argument("--tokens", type=int, default=0, help="distinct signed-in people (the server's BUBBLES_LT_USERS)")
    ap.add_argument("--android", type=float, default=0, help="share of people on the Android app, 0 to 1")
    ap.add_argument("--timeout", type=float, default=30, help="seconds a person waits for an answer")
    ap.add_argument("--smoke", action="store_true")
    a = ap.parse_args()
    if urlparse(a.base).hostname not in ("127.0.0.1", "localhost"):
        raise SystemExit("Load tests only run against a local server.")
    if a.smoke:
        a.users, a.seconds = [5], 8
    failed = unsafe = 0
    for users in a.users:
        f, u = asyncio.run(level(users, a))
        failed, unsafe = failed + f, unsafe + u
    raise SystemExit(1 if unsafe or (a.smoke and failed) else 0)


if __name__ == "__main__":
    main()
