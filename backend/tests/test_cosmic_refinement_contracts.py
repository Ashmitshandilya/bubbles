import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_intelligence_brief_is_authenticated_and_bounded():
    source = (ROOT / "main.py").read_text(encoding="utf-8")
    tree = ast.parse(source)
    fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "intelligence_brief")
    body = ast.unparse(fn)
    assert "get_authenticated_user(authorization)" in body
    assert "min(request.days, 90)" in body
    assert "actions" in body
    assert "companion" in body
    assert "learning" in body


def test_public_landing_explains_memory_and_safety():
    """The public home page is the landing page (Landing v2, Renovation 2 Phase 2); it must keep the
    memory model and the no-diagnosis/safety framing visible to visitors. Its copy lives in landing/classic/data.ts
    and the footer in classic/Landing.tsx. The memory sentence changed with the "saving from chat" rules: clear,
    plain things are saved at once, and symptoms and medicine are always asked first."""
    page = (ROOT.parent / "frontend/app/page.tsx").read_text(encoding="utf-8")
    landing = (ROOT.parent / "frontend/app/landing/classic/Landing.tsx").read_text(encoding="utf-8")
    copy = (ROOT.parent / "frontend/app/landing/classic/data.ts").read_text(encoding="utf-8")
    assert "<Landing" in page
    assert "Symptoms and medicine are always asked first" in copy
    assert "never diagnoses" in copy
    assert "Emergencies come first" in copy
    assert "fixed rules before any AI sees them" in copy
    assert "Not a medical device" in landing or "not a medical device" in landing
