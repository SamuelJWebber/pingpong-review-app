#!/bin/sh
# Makes two SYNTHETIC test-pattern videos (no table tennis, no people) for scripts/e2e_app.js.
# The e2e test needs a main video longer than 600 s (it marks points at 100 s, 200 s, 300 s).
# Usage: sh scripts/make_synthetic_videos.sh OUTDIR
set -e
D="${1:-/tmp/pp-synthetic}"; mkdir -p "$D"
ffmpeg -v error -y -f lavfi -i testsrc=duration=700:size=640x360:rate=10 -pix_fmt yuv420p -g 10 "$D/main.mp4"
ffmpeg -v error -y -f lavfi -i testsrc2=duration=30:size=640x360:rate=10 -pix_fmt yuv420p -g 10 "$D/other.mp4"
echo "$D/main.mp4 $D/other.mp4"
