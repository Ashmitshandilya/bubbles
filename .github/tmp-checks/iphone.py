"""Temporary (removed before the pull request is ready): the web app in WebKit, Safari's engine, at iPhone sizes, in both looks."""
import base64
import json
import urllib.request

from playwright.sync_api import sync_playwright

WEB = "http://localhost:3100"
ROUTES = """/ /login /android /privacy /terms /password /onboarding /dashboard /companion /insights /health /quit /profile /settings /calm /sleep
/mood /mind /cycle /care /family /family/summary /fitness /fitness/calories /fitness/workouts /fitness/progress /fitness/diet /body /orbit /orbit/talk
/nutrition /hydration /weight /vitals /symptoms /medications /labs /visits /reports /allergies /conditions /eyes /activity /community /notifications
/learn /features /partner /privacy-choices /safety /wrapped /profile/understanding /profile/stars""".split()
SHOTS = {"/", "/login", "/dashboard", "/companion", "/insights", "/health", "/quit", "/profile", "/orbit/talk", "/sleep", "/cycle"}
THEME = {"light": "#FFF5F9", "dark": "#050A12"}


def api(path, method, body):
    req = urllib.request.Request(f"http://127.0.0.1:8001{path}", json.dumps(body).encode(), method=method,
                                 headers={"Authorization": "Bearer preview", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        print(method, path, r.status, flush=True)


def send(name, data):
    text = base64.b64encode(data).decode()
    for i in range(0, len(text), 4000):
        print(f"SHOT {name} {text[i:i + 4000]}")
    print("shot", name, flush=True)


api("/onboarding/answers", "PUT", {"answers": {"preferred_name": "Riya", "birth_date": "1999-03-14", "body": "female", "language": "english",
                                               "main_goal": "sleep", "conditions_any": "no", "sleep_pattern": "seven_eight",
                                               "stress_level": "sometimes", "periods": "regular"}})
api("/onboarding/complete", "POST", {})
with sync_playwright() as pw:
    browser = pw.webkit.launch()
    for device in ("iPhone 13", "iPhone SE"):
        for look, other in (("light", "dark"), ("dark", "light")):
            # The device is set to the other look, so only the person's own choice can give the right one.
            ctx = browser.new_context(**pw.devices[device], color_scheme=other)
            ctx.add_init_script(f"localStorage.setItem('bubbles.appearance', '{look}')")
            for route in ROUTES:
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(f"page error: {e}"))
                # Safari skips the one viewport key meant for Android's keyboard and says so; that is expected.
                page.on("console", lambda m: errors.append(f"console: {m.text}") if m.type == "error" and "interactive-widget" not in m.text else None)
                try:
                    page.goto(WEB + route, wait_until="networkidle", timeout=45000)
                    page.wait_for_timeout(700)
                    found = page.evaluate("""() => ({
                        look: document.documentElement.dataset.appearance,
                        bar: document.querySelector('meta[name="theme-color"]')?.content,
                        wide: document.documentElement.scrollWidth - innerWidth,
                        small: [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea')]
                            .filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).length,
                    })""")
                    bad = list(errors)
                    if found["look"] != look: bad.append(f"look is {found['look']}")
                    if (found["bar"] or "").upper() != THEME[look]: bad.append(f"browser bar is {found['bar']}")
                    if found["wide"] > 1: bad.append(f"{found['wide']}px wider than the screen")
                    if found["small"]: bad.append(f"{found['small']} fields under 16px")
                    if bad:
                        print(f"FINDING {device} {look} {route}: {bad[:4]}", flush=True)
                    if device == "iPhone 13" and route in SHOTS:
                        name = f"{look}{route.replace('/', '-') if route != '/' else '-landing'}"
                        send(name, page.screenshot(type="jpeg", quality=75, scale="css"))
                        if route in ("/", "/dashboard"):
                            page.evaluate("scrollTo(0, 700)")
                            page.wait_for_timeout(700)
                            send(name + "-scrolled", page.screenshot(type="jpeg", quality=75, scale="css"))
                except Exception as e:  # a page that never settles is a finding, not the end of the run
                    print(f"FINDING {device} {look} {route}: {str(e).splitlines()[0]}", flush=True)
                page.close()
            ctx.close()
            print("done", device, look, flush=True)
    # A new person's first visit on an iPhone: the sign-in form is there, and every tour card stays on the screen.
    for look in ("light", "dark"):
        ctx = browser.new_context(**pw.devices["iPhone 13"])
        ctx.add_init_script(f"localStorage.setItem('bubbles.appearance', '{look}')")
        page = ctx.new_page()
        page.goto(WEB + "/login", wait_until="networkidle")
        page.wait_for_timeout(3000)
        print(f"PROBE {look} login fields on screen: {page.locator('input[type=email]').count()} at {page.url}", flush=True)
        send(f"{look}-signin", page.screenshot(type="jpeg", quality=75, scale="css"))
        page.goto(WEB + "/dashboard?tour=1", wait_until="networkidle")
        card = page.locator("[aria-labelledby=tour-title]")
        try:
            card.wait_for(timeout=20000)
            for step in range(1, 6):
                page.wait_for_timeout(1500)
                box = card.bounding_box()
                seen = box["y"] >= 0 and box["y"] + box["height"] <= page.viewport_size["height"]
                lit = card.evaluate("(d) => { const r = d.previousElementSibling.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }")
                print(f"PROBE {look} tour step {step}: card {'on' if seen else 'OFF'} screen at {round(box['y'])}, what it points at {'on' if lit else 'OFF'} screen", flush=True)
                send(f"{look}-tour-{step}", page.screenshot(type="jpeg", quality=75, scale="css"))
                page.locator("[aria-labelledby=tour-title] button").last.click()
                if not card.count():
                    break
        except Exception as e:
            print(f"PROBE {look} tour: {str(e).splitlines()[0]}", flush=True)
        ctx.close()
    browser.close()
