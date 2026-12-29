#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for name in None Aurora; do
    build/BloodLid.app/Contents/MacOS/viewer --profile "$name" 2>"$log" &
    pid=$!
    sleep 3
    cat "$log"
    window=$(sed -n 's/^window //p' "$log")
    test -n "$window"
    file=mac-main
    if [ "$name" = Aurora ]; then file=mac-aurora; fi
    screencapture -x -o -l"$window" "captures/$file.png"
    wait "$pid"
    tail -1 "$log"
done
