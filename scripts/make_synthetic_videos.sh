#!/bin/sh
# Makes three SYNTHETIC test-pattern videos (no table tennis, no people) for scripts/e2e_app.js.
#   main.mp4    700 s. The e2e test marks points at 100 s, 200 s, 300 s and later, so it needs more than 600 s.
#   other.mp4   30 s, a different file, to show a session is not carried over to another video.
#   motion.mp4  30 s: still 0-5, moving 5-11, still 11-18, moving 18-25, still 25-30. For the point-suggestion scan.
# Usage: sh scripts/make_synthetic_videos.sh OUTDIR
set -e
D="${1:-/tmp/pp-synthetic}"; mkdir -p "$D"
ffmpeg -v error -y -f lavfi -i testsrc=duration=700:size=640x360:rate=10 -pix_fmt yuv420p -g 10 "$D/main.mp4"
ffmpeg -v error -y -f lavfi -i testsrc2=duration=30:size=640x360:rate=10 -pix_fmt yuv420p -g 10 "$D/other.mp4"
ffmpeg -v error -y \
  -f lavfi -i "color=c=gray:s=640x360:r=10:d=5" -f lavfi -i "testsrc2=s=640x360:r=10:d=6" \
  -f lavfi -i "color=c=gray:s=640x360:r=10:d=7" -f lavfi -i "testsrc2=s=640x360:r=10:d=7" \
  -f lavfi -i "color=c=gray:s=640x360:r=10:d=5" \
  -filter_complex "[0:v][1:v][2:v][3:v][4:v]concat=n=5:v=1:a=0,format=yuv420p[v]" -map "[v]" -g 10 "$D/motion.mp4"
echo "$D/main.mp4 $D/other.mp4 $D/motion.mp4"
