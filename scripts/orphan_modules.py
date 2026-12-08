"""Orphan-module check: every backend module must be imported by some other backend module, or be a named entry point.

A module that only tests import is dead code that the tests keep alive (this is how whole families of early "batch" modules stayed behind
after their routes were removed). The scan is transitive: removing the only caller of a module makes that module an orphan too.

    python scripts/orphan_modules.py     # exit 1 and list the orphans

ENTRY_POINTS are the files that are started, not imported (the app, the preview server and the command-line tools), each with its reason.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1] / "backend"

ENTRY_POINTS = {
    "main": "the FastAPI app (uvicorn main:app)",
    "preview_server": "development preview API (BUBBLES_PREVIEW=1), started by hand",
    "eval_retrieval": "command-line tool: measures retrieval against the live store (CLAUDE.md, RAG section)",
    "rag_ingest": "command-line tool: loads one document into the evidence store",
    "rag_bulk_ingest": "command-line tool: loads the evidence corpus (DEPLOY.md)",
    "rag_nutrient_ingest": "command-line tool: loads the nutrient pages (docs/OWNER_TODO.md)",
    "build_lay_synonyms": "command-line tool: builds the lay-term synonym table read by query_expand",
    "vulture_allow": "false-positive list read by `python -m vulture`, never imported",
    "rag_links": "command-line tool as well as a retrieval layer: `python rag_links.py --apply` tags the link documents",
}


def importers(name: str, sources: dict[str, str], alive: set[str]) -> list[str]:
    pattern = re.compile(
        rf"(^|\n)[ \t]*(from[ \t]+{name}\b|import[ \t]+(?:[\w, \t]*[ \t,])?{name}\b)|__import__\(['\"]{name}['\"]|import_module\(['\"]{name}['\"]"
    )
    return [other for other in alive if other != name and pattern.search(sources[other])]


def find_orphans() -> list[str]:
    sources = {p.stem: p.read_text(encoding="utf-8", errors="ignore") for p in BACKEND.glob("*.py")}
    alive = set(sources)
    orphans: list[str] = []
    changed = True
    while changed:
        changed = False
        for name in sorted(alive):
            if name not in ENTRY_POINTS and not importers(name, sources, alive):
                alive.discard(name)
                orphans.append(name)
                changed = True
    return orphans


def main() -> int:
    missing = [name for name in ENTRY_POINTS if not (BACKEND / f"{name}.py").exists()]
    for name in missing:
        print(f"stale entry point: {name} (the file is gone; remove it from ENTRY_POINTS)")
    orphans = find_orphans()
    for name in orphans:
        print(f"orphan module: backend/{name}.py (nothing but tests imports it: delete it with its tests, or wire it in)")
    print(f"{len(list(BACKEND.glob('*.py')))} modules, {len(orphans)} orphans")
    return 1 if orphans or missing else 0


if __name__ == "__main__":
    sys.exit(main())
