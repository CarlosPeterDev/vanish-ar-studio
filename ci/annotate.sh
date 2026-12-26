#!/usr/bin/env bash
# Runs a build and repeats its errors as annotations, which are readable without downloading logs.
log=$(mktemp)
"$@" 2>&1 | tee "$log"
status=${PIPESTATUS[0]}
if [ "$status" != 0 ]; then
  grep -E '^e: |error:|Error:|What went wrong|FAILED|Could not|Exception:' -A2 "$log" | head -40 | while IFS= read -r l; do echo "::error::$l"; done
fi
exit "$status"
