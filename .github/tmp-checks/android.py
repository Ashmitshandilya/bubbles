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
    send(name, picture)


def send(name, picture):
    buf = io.BytesIO()
    picture.resize((540, 1200)).save(buf, "JPEG", quality=80)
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


def start():
    adb("shell", "am", "start", "-n", f"{PKG}/in.heybubbles.app.MainActivity")


def fresh(mode):
    adb("shell", "cmd", "uimode", "night", "yes" if mode == "night" else "no")
    adb("shell", "pm", "clear", PKG)
    adb("shell", "pm", "grant", PKG, "android.permission.POST_NOTIFICATIONS")
    start()


def orbit(p):
    tab("Today")
    top()
    if tap("Orbit"):
        time.sleep(3)
        shot(p("orbit"))
        if tap("Heart-to-heart"):
            time.sleep(3)
            shot(p("orbit-talk"))
            back()
        back()


def run(mode):
    fresh(mode)
    p = lambda n: f"{mode}-{n}"
    if not wait("Use demo data", 90):
        swipe()
    shot(p("sign-in"))
    tap("Use demo data")
    wait("Quick log", 90)
    if wait("Skip", 8):
        shot(p("tour"))
        tap("Skip", scrolls=0)
    shot(p("today"))
    swipe()
    shot(p("today-more"))
    top()
    tab("Talk")
    time.sleep(3)
    shot(p("talk"))
    tab("Track")
    time.sleep(3)
    shot(p("track"))
    if tap("Sleep"):
        shot(p("sleep"))
        back()
    tab("Me")
    shot(p("me"))
    orbit(p)


def choice(phone, pick):
    """Pick a look inside the app that differs from the phone's, then check other screens and a cold start follow it."""
    p = lambda n: f"{phone}-phone-chose-{pick.lower()}-{n}"
    tab("Me")
    top()
    if not tap(pick, scrolls=4):
        return
    time.sleep(3)
    shot(p("me"))
    tab("Today")
    top()
    shot(p("today"))
    orbit(p)
    adb("shell", "am", "force-stop", PKG)
    start()
    with open(f"{OUT}/splash.png", "wb") as f:
        f.write(adb("exec-out", "screencap", "-p", binary=True))
    send(p("opening"), Image.open(f"{OUT}/splash.png").convert("RGB"))
    time.sleep(8)
    shot(p("reopened"))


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
    api("/orbit/profile", "PUT", {"status": "committed", "partner_word": "Sam"})


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    finish_setup()
    phone = os.environ["PHONE"]
    run(phone)
    choice(phone, "Dark" if phone == "day" else "Light")
    log = adb("logcat", "-d", "-b", "crash")
    with open(f"{OUT}/crash.log", "w") as f:
        f.write(log)
    print("labels not found:", missed)
    if PKG in log:
        print(log[-6000:])
        sys.exit("the app crashed")
