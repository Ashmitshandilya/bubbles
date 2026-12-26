"""TEMPORARY. Prints test results and small copies of the pictures into the job log (the artifact host is blocked where they are read)."""
import base64
import glob
import io
import xml.etree.ElementTree as ET

from PIL import Image

for path in glob.glob("/tmp/results-*/**/*.xml", recursive=True):
    for case in ET.parse(path).getroot().iter("testcase"):
        bad = case.find("failure")
        print("RESULT", path.split("/")[2], case.get("classname"), case.get("name"), "FAIL" if bad is not None else "ok")
        if bad is not None:
            print("\n".join((bad.text or "").splitlines()[:14]))
for path in sorted(glob.glob("/tmp/logcat-*.txt")):
    print("LOGCAT", path)
    print("".join(l for l in open(path, errors="replace") if "LabReader" in l or "WalkTest" in l or "AndroidRuntime" in l)[-6000:])
for path in sorted(glob.glob("/tmp/shots/*.png")):
    image = Image.open(path).convert("RGB")
    image.thumbnail((360, 800))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=62)
    print("SHOT", path.split("/")[-1], base64.b64encode(out.getvalue()).decode())
