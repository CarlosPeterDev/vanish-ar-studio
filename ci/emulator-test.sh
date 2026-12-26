#!/usr/bin/env bash
# Installs the debug app, drives every effect and records what the device reported.
set -u
mkdir -p evidence
adb install -r -g --abi arm64-v8a apps/android/app/build/outputs/apk/github/debug/app-github-debug.apk
adb logcat -c
adb shell am start -n com.carlospeter.vanishar.dev/com.carlospeter.vanishar.MainActivity --ez autotest true
sleep 8; adb exec-out screencap -p > evidence/1-idle.png
for i in $(seq 1 60); do adb logcat -d -s VanishARTest | grep -q HANDS_ && break; sleep 2; done
sleep 1; adb exec-out screencap -p > evidence/2-covering.png
sleep 8; adb exec-out screencap -p > evidence/3-vanished.png
adb logcat -d -s VanishARTest VanishAR AndroidRuntime > evidence/log.txt
grep -E 'STATE|_OK|_FAIL' evidence/log.txt | tac | head -45 | while IFS= read -r l; do echo "::notice::${l:19}"; done
grep -A12 'FATAL EXCEPTION' evidence/log.txt | head -14 | while IFS= read -r l; do echo "::error::${l:19}"; done
if ! grep -q SEGMENT_OK evidence/log.txt; then
  echo "::warning::Person segmentation did not run on this emulator: $(grep -m1 -o 'GL_INVALID_ENUM.*' evidence/log.txt | cut -c1-200)"
fi
grep -q 'SHADERS_OK bats' evidence/log.txt && ! grep -qE 'SHADERS_FAIL|FATAL EXCEPTION' evidence/log.txt
