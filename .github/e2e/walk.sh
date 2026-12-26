#!/bin/bash
# TEMPORARY, removed before the pull request. Runs the walk in day and then night against the preview server.
set -u
root="$PWD"
mkdir -p /tmp/shots
for theme in Light Dark; do
  (cd "$root/backend" && BUBBLES_PREVIEW=1 python preview_server.py > /tmp/preview-$theme.log 2>&1) &
  for i in $(seq 1 120); do curl -sf http://127.0.0.1:8001/health > /dev/null && break; sleep 2; done
  python "$root/.github/e2e/reset.py"
  adb logcat -c
  (cd "$root/native" && ./gradlew connectedDebugAndroidTest --no-daemon -PBUBBLES_API_URL=http://10.0.2.2:8001 -Pandroid.testInstrumentationRunnerArguments.theme=$theme) || echo "WALK $theme FAILED"
  adb logcat -d -s LabReader:* LabReaderTest:* WalkTest:* AndroidRuntime:E TestRunner:* > /tmp/logcat-$theme.txt
  mkdir -p /tmp/results-$theme && cp -r "$root/native/app/build/outputs/androidTest-results/." /tmp/results-$theme/
  adb pull /data/local/tmp/shots/. /tmp/shots/
  grep -E "Traceback|Error|\" 5[0-9][0-9] " /tmp/preview-$theme.log | head -30
  pkill -f preview_server.py
  sleep 3
done
