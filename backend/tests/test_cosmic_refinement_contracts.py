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
    """The public home page is two stories, one for day and one for night; whichever a visitor sees must keep the
    memory model and the no-diagnosis/safety framing. Clear, plain things are saved at once, and symptoms and
    medicine are always asked first. /features and /safety read their copy from landing/data.ts."""
    app = ROOT.parent / "frontend/app"
    read = lambda name: (app / name).read_text(encoding="utf-8")
    page = read("page.tsx")
    assert "<DayStory" in page and "<NightStory" in page

    shared = read("landing/data.ts")
    night = read("landing/night/data.ts") + read("landing/night/NightStory.tsx")
    for copy in (shared, night):
        assert "Symptoms and medicine are always asked first" in copy
        assert "never diagnoses" in copy
        assert "Emergencies come first" in copy
        assert "fixed rules before any AI sees them" in copy
    assert "Not a medical device" in night

    day = read("landing/day/DayStory.tsx")
    assert "symptoms and medicine are asked first" in day
    assert "never diagnoses" in day
    assert "from fixed safety rules, before any AI is involved" in day
    assert "not a medical device" in day
