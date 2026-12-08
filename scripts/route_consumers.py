"""Route-consumer check: every backend route must have a caller, or a reason to stay.

A route is "used" when some client names its path (and method) in a string: the web app, the admin console, the Android app, the
GitHub workflows or the load test. A path with parameters (``/health/{slug}``) matches any one segment, a literal, a ``${...}`` or a
Kotlin ``$name``. The method is read from the call: ``method: "POST"`` after the path, ``("POST", "/x"`` or ``post(`` before it, else GET.

    python scripts/route_consumers.py            # exit 1 when a route has no caller and no line in the allow file
    python scripts/route_consumers.py --list     # print every route with its callers (for deciding what to do)

``scripts/route_consumers.allow`` holds one route per line, ``METHOD /path  # the reason it stays`` (an ops or health check, a rule in
CLAUDE.md, or a planned feature). A stale line (the route is gone or now has a caller) also fails, so the file cannot rot.
A route built from parts that this scan cannot see is a false positive: allow it with that reason.
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
ALLOW = Path(__file__).with_suffix(".allow")

CLIENT_DIRS = [ROOT / "frontend" / d for d in ("app", "components", "lib", "scripts")] + [
    ROOT / "native" / "app" / "src" / "main",
    ROOT / ".github" / "workflows",
    BACKEND / "loadtest",
]
CLIENT_SUFFIXES = {".ts", ".tsx", ".js", ".mjs", ".kt", ".java", ".yml", ".yaml", ".py"}
SKIP_PARTS = {"node_modules", ".next", ".renovation-check", "__pycache__"}
# The check's own allow files and tests are not callers.
SKIP_NAMES = {"renovation-check.allow"}

PARAM = r"(?:\$\{[^}]*\}|\$\w+|[^/\"'`\s?#$]+)"
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")


def load_routes() -> list[tuple[str, str]]:
    os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
    os.environ.setdefault("SUPABASE_SECRET_KEY", "x")
    os.environ.setdefault("BUBBLES_OPS_PERSIST", "0")
    sys.path.insert(0, str(BACKEND))
    import main  # noqa: PLC0415

    found: set[tuple[str, str]] = set()

    def walk(routes, prefix=""):
        for r in routes:
            inner = getattr(r, "original_router", None)
            if inner is not None:
                walk(inner.routes, prefix + (getattr(r.include_context, "prefix", "") or ""))
            elif hasattr(r, "methods") and r.methods:
                for m in r.methods - {"HEAD", "OPTIONS"}:
                    found.add((m, prefix + r.path))

    walk(main.app.routes)
    return sorted(found, key=lambda x: (x[1], x[0]))


def client_files():
    for base in CLIENT_DIRS:
        if base.is_file():
            continue
        for p in base.rglob("*") if base.exists() else []:
            if p.is_file() and p.suffix in CLIENT_SUFFIXES and not SKIP_PARTS & set(p.parts) and p.name not in SKIP_NAMES:
                if p.name.endswith((".test.ts", ".test.tsx", ".test.mjs")):
                    continue
                yield p


def pattern_for(path: str) -> re.Pattern[str]:
    parts = re.split(r"(\{[^}]+\})", path)
    body = "".join(PARAM if p.startswith("{") else re.escape(p) for p in parts if p)
    return re.compile(body + r"(?=[\"'`?#\s),;]|$)")


# Helpers whose name already says the method (a call to them with a path is a call with that method).
TRANSPARENT = {"withToday"}  # wrappers that only build the path: the method is read from the call around them
HELPER_METHOD = {"confirmThen": "DELETE", "useAdminQuery": "GET", "adminFetch": "GET"}


def call_region(text: str, end: int, widen: bool = False) -> str:
    """The rest of the call the path is an argument of: up to the bracket that closes it."""
    depth = 0
    for i in range(end, min(len(text), end + 700)):
        c = text[i]
        if c in "({[":
            depth += 1
        elif c in ")}]":
            depth -= 1
            if depth < 0:
                return text[end:i] + (call_region(text, i + 1) if widen else "")
    return text[end:end + 700]


def method_at(text: str, start: int, end: int) -> str:
    before = text[max(0, start - 220):start]
    wrapper = re.search(r"(\w+)\s*\(\s*[\"'`]?$", before)
    region = call_region(text, end, widen=bool(wrapper and wrapper.group(1) in TRANSPARENT))
    hit = re.search(r"method:\s*[\"'`](\w+)", region)
    if hit and hit.group(1).upper() in METHODS:
        return hit.group(1).upper()
    hit = re.match(r"[\"'`]?\s*,\s*[\"'`](GET|POST|PUT|PATCH|DELETE)[\"'`]", region) or re.search(r",\s*[\"'`](GET|POST|PUT|PATCH|DELETE)[\"'`]\s*[,)]", region)
    if hit:
        return hit.group(1)
    hit = re.search(r"[\"'`](GET|POST|PUT|PATCH|DELETE)[\"'`]\s*,\s*[\"'`]?(?:\$\{[^}]*\})?$", before)
    if hit:
        return hit.group(1)
    hit = re.search(r"(\w+)\s*(?:<[^()]*>)?\(\s*(?:[^()]*?,\s*)?[\"'`]?(?:\$\{[^}]*\})?$", before)
    name = hit.group(1) if hit else ""
    if name in HELPER_METHOD:
        return HELPER_METHOD[name]
    # useBubblesQuery(path, { ...question }) is a POST that only carries a question; with no body it is a GET.
    if name in {"useBubblesQuery", "call"} and re.match(r"[\"'`]?\s*,\s*\{", region):
        return "POST"
    if name.lower() in {"get", "post", "put", "patch", "delete"}:
        return name.upper()
    hit = re.search(r"-X\s+(GET|POST|PUT|PATCH|DELETE)\b", before)
    if hit:
        return hit.group(1)
    return "GET"


def callers(routes, files):
    texts = {p: p.read_text(encoding="utf-8", errors="ignore") for p in files}
    patterns = {r: pattern_for(r[1]) for r in routes}
    used: dict[tuple[str, str], set[str]] = {r: set() for r in routes}
    for p, text in texts.items():
        rel = str(p.relative_to(ROOT))
        for r, pat in patterns.items():
            for m in pat.finditer(text):
                if m.start() and re.match(r"[A-Za-z0-9_\-.]", text[m.start() - 1]) and not re.search(r"https?://[\w.\-]+(?::\d+)?$", text[max(0, m.start() - 80):m.start()]):
                    continue  # the tail of a longer path (/me/understanding is not /understanding), unless it follows a host name
                line_start = text.rfind("\n", 0, m.start()) + 1
                if text[line_start:m.start()].lstrip().startswith(("//", "*", "/*", "#")):
                    continue  # a comment names the route; it does not call it
                if method_at(text, m.start(), m.end()) == r[0]:
                    used[r].add(rel)
                    break
    return used


def read_allow() -> dict[tuple[str, str], str]:
    out: dict[tuple[str, str], str] = {}
    if not ALLOW.exists():
        return out
    for n, line in enumerate(ALLOW.read_text(encoding="utf-8").splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        route, _, reason = line.partition("#")
        bits = route.split()
        if len(bits) != 2 or bits[0] not in METHODS or not reason.strip():
            sys.exit(f"{ALLOW.name}:{n}: write `METHOD /path  # reason` (a reason is required)")
        out[(bits[0], bits[1])] = reason.strip()
    return out


def main() -> int:
    routes = load_routes()
    used = callers(routes, list(client_files()))
    if "--list" in sys.argv:
        for r in routes:
            print(f"{r[0]:6} {r[1]:55} {', '.join(sorted(used[r])[:2]) or '-'}")
        return 0
    allow = read_allow()
    unused = [r for r in routes if not used[r]]
    missing = [r for r in unused if r not in allow]
    stale = [r for r in allow if r not in used or used[r]]
    for r in missing:
        print(f"no caller: {r[0]} {r[1]}  (wire it in, delete it, or allow it with a reason)")
    for r in stale:
        print(f"stale allow line: {r[0]} {r[1]}  (the route is gone or has a caller now)")
    print(f"{len(routes)} routes, {len(unused)} without a caller, {len(allow)} allowed")
    return 1 if missing or stale else 0


if __name__ == "__main__":
    raise SystemExit(main())
