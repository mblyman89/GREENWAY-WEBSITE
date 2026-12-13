#!/bin/bash
# Screenshot every /workspace/after/*.html (served on :8811) into docs/books-overhaul/shots/after/<label>.png
# Uses browser-tool (already-running Chromium). Full-page via JS height not available, so viewport shot + scroll shot.
OUTD=/workspace/GREENWAY-WEBSITE/docs/books-overhaul/shots/after
mkdir -p "$OUTD"
cd /workspace/after
for f in *.html; do
  b="${f%.html}"
  browser-tool navigate "http://localhost:8811/$f" > /tmp/nav.log 2>&1
  sleep 1
  browser-tool screenshot "$b.png" > /tmp/ss.log 2>&1
  p=$(grep -oE "/workspace/[^ ]+\.png" /tmp/ss.log | tail -1)
  [ -n "$p" ] && cp "$p" "$OUTD/$b.png" && echo "ok $b" || echo "FAIL $b"
done
echo ALLDONE
