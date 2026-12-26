#!/bin/bash
# TEMPORARY, removed before the pull request. Runs the walk in one look ($THEME) against the preview server, one test at a time, so
# that a lost emulator names the test it was lost on.
set -u
root="$PWD"
theme="$THEME"
pkg=in.heybubbles.app.debug
mkdir -p /tmp/shots
: > /tmp/results.txt
(cd "$root/backend" && BUBBLES_PREVIEW=1 python preview_server.py > /tmp/preview.log 2>&1) &
for i in $(seq 1 120); do curl -sf http://127.0.0.1:8001/health > /dev/null && break; sleep 2; done
PART="$PART" python "$root/.github/e2e/reset.py"
(cd "$root/native" && ./gradlew installDebug installDebugAndroidTest --no-daemon -q -PBUBBLES_API_URL=http://10.0.2.2:8001) || echo "WALK install FAILED"
adb shell appwidget grantbind --package $pkg --user 0 || echo "WALK grantbind FAILED"
adb logcat -c
adb shell settings put global hide_error_dialogs 1
adb logcat -v time > /tmp/logcat.txt 2>&1 &
one() {
  timeout 240 adb shell am instrument -w -e theme "$theme" -e class "in.heybubbles.app.$1" $pkg.test/androidx.test.runner.AndroidJUnitRunner > /tmp/one.txt 2>&1
  if grep -q "^OK (" /tmp/one.txt; then echo "RESULT $theme $1 ok"; else echo "RESULT $theme $1 FAIL"; head -40 /tmp/one.txt; fi >> /tmp/results.txt
  timeout 60 adb pull /data/local/tmp/shots/. /tmp/shots/ > /dev/null 2>&1
  if ! timeout 20 adb shell true; then echo "EMULATOR LOST after $1" >> /tmp/results.txt; tail -5 /tmp/results.txt; return 1; fi
}
if [ "$PART" = new ]; then
  # The two breathing screens go last: their endless animation is what takes a software-drawn emulator down.
  tests="LabReaderDeviceTest LoginScreenTest WalkTest#t01_today WalkTest#t05_family WalkTest#t06_wrapped WalkTest#t04_quit WalkTest#t02_mind WalkTest#t03_calm"
else
  tests="WalkTest#t07_talk WalkTest#t08_today_why WalkTest#t14_lanes WalkTest#t15_tray_and_chips WalkTest#t09_days WalkTest#t10_me_pages WalkTest#t11_people_and_cycle WalkTest#t12_care_and_lab_reader WalkTest#t16_widgets WalkTest#t13_body"
fi
for t in $tests; do
  one "$t" || break
done
grep -E "Traceback|Error|\" 5[0-9][0-9] " /tmp/preview.log | head -30
pkill -f preview_server.py
pkill -f "adb logcat"
true
