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
install() {
  (cd "$root/native" && ./gradlew installDebug installDebugAndroidTest --no-daemon -q -PBUBBLES_API_URL=http://10.0.2.2:8001) || echo "WALK install FAILED"
  adb shell appwidget grantbind --package $pkg --user 0 || echo "WALK grantbind FAILED"
  adb shell settings put global hide_error_dialogs 1
}
install
adb logcat -c
adb logcat -v time > /tmp/logcat.txt 2>&1 &
one() {
  timeout 240 adb shell am instrument -w -e theme "$theme" -e class "in.heybubbles.app.$1" $pkg.test/androidx.test.runner.AndroidJUnitRunner > /tmp/one.txt 2>&1
  timeout 60 adb pull /data/local/tmp/shots/. /tmp/shots/ > /dev/null 2>&1
  timeout 20 adb shell true || return 1
  if grep -q "^OK (" /tmp/one.txt; then echo "RESULT $theme $1 ok"; else echo "RESULT $theme $1 FAIL"; head -40 /tmp/one.txt; fi >> /tmp/results.txt
}
# The software-drawn emulator on these machines dies now and then. Start it again and give the same test another go.
revive() {
  adb kill-server
  pkill -f "qemu-system" ; sleep 5
  "$ANDROID_HOME/emulator/emulator" -avd test -no-window -gpu swangle_indirect -noaudio -no-boot-anim -camera-back none -no-snapshot > /tmp/emulator.log 2>&1 &
  timeout 180 adb wait-for-device
  for i in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done
  sleep 10
  install
  adb logcat -v time >> /tmp/logcat.txt 2>&1 &
}
# Each part gets its own emulator, so a lost one costs little. The moving screens have their own: their endless animation is what
# takes a software-drawn emulator down.
case "$PART" in
  new) tests="LabReaderDeviceTest LoginScreenTest WalkTest#t01_today WalkTest#t05_family WalkTest#t06_wrapped" ;;
  moving) tests="WalkTest#t04_quit WalkTest#t02_mind WalkTest#t03_calm" ;;
  lanes) tests="WalkTest#t14_lanes WalkTest#t15_tray_and_chips WalkTest#t16_widgets" ;;
  *) tests="WalkTest#t07_talk WalkTest#t08_today_why WalkTest#t09_days WalkTest#t10_me_pages WalkTest#t11_people_and_cycle WalkTest#t12_care_and_lab_reader WalkTest#t13_body" ;;
esac
for t in $tests; do
  for attempt in 1 2 3; do
    one "$t" && break
    echo "EMULATOR LOST during $t, attempt $attempt" >> /tmp/results.txt
    revive
    PART="$PART" python "$root/.github/e2e/reset.py"
  done
done
grep -E "Traceback|Error|\" 5[0-9][0-9] " /tmp/preview.log | head -30
pkill -f preview_server.py
pkill -f "adb logcat"
true
