"""TEMPORARY. Prints test results and small copies of the pictures into the job log (the artifact host is blocked where they are read)."""
import base64
import glob
import io

from PIL import Image

print(open("/tmp/results.txt", errors="replace").read())
keep = ("LabReader", "WalkTest", "AndroidRuntime", "FATAL", "DEBUG   ", "TestRunner", "lowmemorykiller")
print("LOGCAT")
lines = open("/tmp/logcat.txt", errors="replace").read().splitlines()
print("\n".join([l for l in lines if any(k in l for k in keep)][-150:]))
print("LOGCAT END")
print("\n".join(lines[-60:]))
for path in sorted(glob.glob("/tmp/shots/*.png")):
    image = Image.open(path).convert("RGB")
    image.thumbnail((360, 800))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=62)
    print("SHOT", path.split("/")[-1], base64.b64encode(out.getvalue()).decode())
