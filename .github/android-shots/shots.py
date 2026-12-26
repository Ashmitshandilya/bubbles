"""Temporary (removed before the pull request is ready): drive the debug app on a CI emulator and take day and night screenshots."""
import base64
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET

from PIL import Image

PKG = "in.heybubbles.app.debug"
OUT = os.environ.get("SHOTS_OUT", "shots")
missed = []


def adb(*args, check=False, binary=False):
    r = subprocess.run(["adb", *args], capture_output=True, check=check, timeout=120)
    return r.stdout if binary else r.stdout.decode("utf-8", "replace")


def nodes():
    for _ in range(2):
        adb("shell", "rm", "-f", "/sdcard/ui.xml")   # a failed dump must not leave the last screen's file behind
        r = subprocess.run(["adb", "shell", "uiautomator", "dump", "/sdcard/ui.xml"], capture_output=True, timeout=120)
        said = (r.stdout + r.stderr).decode("utf-8", "replace")
        xml = adb("exec-out", "cat", "/sdcard/ui.xml")
        try:
            return [n.attrib for n in ET.fromstring(xml).iter("node")]
        except ET.ParseError:
            print("dump failed:", said.strip()[:200], flush=True)
            time.sleep(2)
    return []


def centre(n):
    a, b, c, d = map(int, re.findall(r"\d+", n["bounds"]))
    return (a + c) // 2, (b + d) // 2


def find(label):
    all_nodes = nodes()
    for test in (lambda v: v == label, lambda v: v.lower().startswith(label.lower())):
        for n in all_nodes:
            if test(n.get("content-desc", "")) or test(n.get("text", "")):
                return n
    return None


def wait(label, seconds=60):
    end = time.time() + seconds
    while time.time() < end:
        if find(label):
            return True
        time.sleep(2)
    return False


def swipe(up=True):
    y1, y2 = (1700, 700) if up else (700, 1700)
    adb("shell", "input", "swipe", "540", str(y1), "540", str(y2), "300")
    time.sleep(1)


def tap(label, scrolls=8):
    for _ in range(scrolls + 1):
        n = find(label)
        # Anything under the floating bar is scrolled up first, so the tap never lands on the bar.
        if n and (centre(n)[1] < 2080 or label in ("Today", "Talk", "Track", "Me", "Skip", "Send")):
            x, y = centre(n)
            adb("shell", "input", "tap", str(x), str(y))
            time.sleep(2)
            return True
        swipe()
    missed.append(label)
    seen = [n.get("text") or n.get("content-desc") for n in nodes()]
    print("not found:", label, "| on screen:", [v for v in seen if v][:30], flush=True)
    return False


def frames():
    m = re.search(r"Total frames rendered: (\d+)", adb("shell", "dumpsys", "gfxinfo", PKG))
    return int(m.group(1)) if m else -1


def shot(name):
    time.sleep(2)
    a = frames()
    time.sleep(3)
    print("frames drawn while idle for 3 s on", name, ":", frames() - a, flush=True)
    path = f"{OUT}/{name}.png"
    for _ in range(3):
        with open(path, "wb") as f:
            f.write(adb("exec-out", "screencap", "-p", binary=True))
        try:
            picture = Image.open(path).convert("RGB")
            break
        except OSError:
            time.sleep(3)
    else:
        print("screencap failed:", name, flush=True)
        return
    buf = io.BytesIO()
    picture.resize((540, 1200)).save(buf, "JPEG", quality=82)
    data = base64.b64encode(buf.getvalue()).decode()
    for i in range(0, len(data), 4000):
        print(f"SHOT {name} {data[i:i + 4000]}")
    print("shot", name, flush=True)


def back():
    adb("shell", "input", "keyevent", "4")
    time.sleep(2)


def tab(name):
    tap(name, scrolls=0)


def top():
    for _ in range(6):
        swipe(up=False)


def run(mode):
    adb("shell", "cmd", "uimode", "night", "yes" if mode == "night" else "no")
    adb("shell", "pm", "clear", PKG)
    adb("shell", "pm", "grant", PKG, "android.permission.POST_NOTIFICATIONS")
    adb("shell", "am", "start", "-n", f"{PKG}/in.heybubbles.app.MainActivity")
    p = lambda n: f"{mode}-{n}"
    if not wait("Use demo data", 90):
        swipe()
    shot(p("01-sign-in"))
    tap("Use demo data")
    wait("Quick log", 90)
    if wait("Skip", 8):
        shot(p("02-tour"))
        tap("Skip", scrolls=0)
    shot(p("03-today"))
    swipe()
    shot(p("04-today-more"))
    swipe()
    shot(p("05-today-end"))
    top()

    tab("Talk")
    time.sleep(3)
    shot(p("06-talk"))
    box = find("Tell me anything")
    if box:
        x, y = centre(box)
        adb("shell", "input", "tap", str(x), str(y))
        adb("shell", "input", "text", "I%sslept%sbadly%sand%shave%sa%sheadache")
        tap("Send", scrolls=0)
        time.sleep(8)
        back()
        shot(p("07-talk-reply"))

    tab("Track")
    time.sleep(3)
    shot(p("08-track"))
    if tap("Sleep"):
        shot(p("09-tracker-sleep"))
        if tap("How did you sleep?"):
            shot(p("10-entry-sheet"))
            back()
            time.sleep(1)
        back()

    tab("Me")
    shot(p("11-me"))
    swipe()
    shot(p("11-me-more"))
    if mode == "day" and tap("Dark", scrolls=2):
        shot(p("17-chosen-dark-on-a-day-phone"))
        tap("Match my device", scrolls=2)
    for label, name in (("Reminders", "12-reminders"), ("How Bubbles understands you", "13-understanding"), ("Stars lens", "14-stars"),
                        ("Partner sharing", "15-partner"), ("Your choices", "16-choices")):
        top()
        if tap(label):
            time.sleep(3)
            shot(p(name))
            back()

    for label, name in (("Orbit", "20-orbit"), ("Cycle", "21-cycle"), ("Patterns", "22-patterns"), ("Care", "23-care"),
                        ("Fitness", "24-fitness"), ("Body map", "25-body"), ("Community", "26-community")):
        tab("Today")
        top()
        if tap(label):
            time.sleep(25 if label == "Body map" else 3)
            if label == "Body map":
                print(adb("logcat", "-d", "-s", "BodyMap", "chromium")[-2000:], flush=True)
            shot(p(name))
            swipe()
            shot(p(name + "-more"))
            if label == "Fitness":
                top()
                if tap("Calorie calculator"):
                    shot(p("27-food-log"))
                    back()
                top()
                if tap("Strict transformation"):
                    time.sleep(3)
                    shot(p("28-transform"))
                    back()
            back()


def api(path, method, body):
    req = urllib.request.Request(f"http://127.0.0.1:8001{path}", json.dumps(body).encode(), method=method,
                                 headers={"Authorization": "Bearer preview", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        print(method, path, r.status, flush=True)


def finish_setup():
    """The same synthetic answers the web renovation check uses."""
    api("/onboarding/answers", "PUT", {"answers": {"preferred_name": "Riya", "birth_date": "1999-03-14", "body": "female", "language": "english",
                                                   "main_goal": "sleep", "conditions_any": "no", "sleep_pattern": "seven_eight",
                                                   "stress_level": "sometimes", "periods": "regular"}})
    api("/onboarding/complete", "POST", {})


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    finish_setup()
    for mode in ("day",):
        run(mode)
    log = adb("logcat", "-d", "-b", "crash")
    with open(f"{OUT}/crash.log", "w") as f:
        f.write(log)
    print("labels not found:", missed)
    if PKG in log:
        print(log[-6000:])
        sys.exit("the app crashed")
