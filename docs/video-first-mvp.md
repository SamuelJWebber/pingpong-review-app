# Video-first coaching app: what the camera actually gives us (2026-11-25)

Evaluation target: the public sample PingPod replay
(app.pingpod.com/replays/6c63310f-46ef-4dc6-bc33-8ab2235308d7,
"East 86th - Private Pod", h264 1920x1080, 30fps, 26.2s), downloaded
with `ppperf.replay --download`. Frames inspected directly.

## What is visible in frame (verified on real frames)

- Fixed, elevated, wide camera: the whole table, net and both players
  are in frame for the entire clip. No panning/zoom.
- **The pod's digital scoreboard is in frame and readable**: big white
  digits on a blue panel (score 18-12, games 1-1, player names visible).
  This is the key asset: score changes in the video mark every point
  with a winner side, no manual charting needed.
- Players: bodies and gross movement clearly visible.
- Ball: visible as a small white blob (a few px at 1080p) when still or
  slow; in-play tracking at 30fps with motion blur is hard.
- NOT resolvable at this angle/resolution: paddle angle, ball spin,
  contact point, footwork detail. Technique diagnosis from this camera
  alone would be overclaiming.

## Detection assessment (measured, not assumed)

| Capability | Status | Evidence |
| --- | --- | --- |
| Replay link -> MP4 | Works | `ppperf.replay --download`, verified live (ffprobe: h264 1080p30) |
| Scoreboard in frame | Works | frames at t=5s, t=13s |
| Score OCR (tesseract) | EXPERIMENTAL | right-side 12 stable; left-side 18 misread as 1/5/6/8/16 across settings; dilation worse; JPEG frames degrade reads (use lossless) |
| Small games digits OCR | Unreliable | thin glyphs misread |
| Ball tracking | Not attempted honestly | few-px target, motion blur at 30fps |
| Player presence/motion | Feasible, unbuilt | large moving regions, standard frame differencing |

`ppperf.scoreboard` ships the calibration + OCR + timeline scaffold
with its limits measured and pinned in tests. Next iteration for
reliable scores: digit template matching against the fixed font and
position (per-camera templates), not tesseract.

## Coaching limits (honest)

- From video alone: point segmentation (once scores read reliably),
  per-point clips, rally-length timing, score-pattern reads (via
  ppperf.matchlog on the OCR'd winner sequence), clip-linked review.
- NOT from this camera: why a stroke failed mechanically. That needs
  closer footage (phone tripod) or vendor tools (PongLens, claims
  unvalidated).

## Ground truth + pipeline results (2026-11-25, manually labeled)

Frame-by-frame inspection of the sample clip (contact sheets at 3-8fps):

| Window | Label |
| --- | --- |
| ~2.0-6.5s | casual warm-up exchanges near the table (periodic strokes), no score change |
| ~6.9-8.5s | THE scored point: serve ~5.0-5.5s, rally, near player's lunge ~7.2-7.5s, far player's return ~8.5-8.7s, ball dead at the left wall ~8.9s, retrieval ~9-9.7s (corrected 2026-11-25: this is the ONLY exchange in the clip, so it is the point the 17.9s flip scored; the button press lagged ~9s) |
| ~14.4-17.5s | walking/ready (motion elevated, peak 3.7); the decisive exchange for the 18-13 flip is NOT visible in this window - corrected 2026-11-25 after closer frame review |
| 17.9s | scoreboard flips 12 -> 13 (digit-zone pixel diff, frame-precise) |
| ~22.3-22.9s | walking; false positive for a naive motion threshold |

Key structural finding: the scoreboard is updated by a person pressing a
button, so the flip LAGS the winning stroke - in the sample by ~9s
(decisive ball ~8.6-8.9s, flip at 17.9s; corrected 2026-11-25 from an
earlier 1.5-3.5s estimate that assumed the walking/ready window was the
point). The lag is unbounded in casual play, so motion cannot be paired
to a flip by proximity alone; candidate windows from burst+flip pairing
are UNVERIFIED. Scoreboard = delayed outcome marker + winner side; the
actual exchange must be found independently of the flip time.

`ppperf.rally` (motion + scoreboard pairing) on the sample outputs
exactly one point event: candidate window 14.4-17.9s, side right.
Correction (2026-11-25): the winner side is right, but the window is an
UNVERIFIED candidate - it shows walking/ready, and the rally that
produced the flip happened earlier (the button lag is real and can
exceed the burst lead-in). The window is therefore NOT a validated
point clip and supports no duration or rally-shape claim. `ppperf.scoretm` (digit template matching) reads both
fixture panels (18-12 and 18-13) exactly, at 97-99% mask agreement,
including the 2-vs-3 discrimination tesseract failed. The tesseract
path is kept as the documented negative result.

## Cross-pod camera test (2026-11-25, two more public replays)

Public replay pages indexed by search (public share links, local testing
only, nothing uploaded): "Feb 28th at Cambridge - Open Pod"
(cambridge-multi-4) and "Dec 12th at West 99th - Open Pod" (w99-multi-2),
both h264 1920x1080 30fps.

Measured domain shift - the one-calibration assumption FAILS across pods:

- Cambridge: TWO tables in frame; the scoreboard is a wall TV top-RIGHT
  showing session info ("Table 4, Plastic 8, 8:00PM-9:00PM"), not a
  score. Gray floor, different angle and lighting.
- West 99th: scoreboard TV top-right with a different layout ("Table 2"
  header, huge outlined digits, reflective glass overlaying room
  reflections on the digits).
- ppperf.rally run unmodified on both: ZERO score changes found (the
  East 86th scoreboard zone does not cover these screens) while motion
  bursts still fire. Exactly the expected failure: geometry is
  per-camera, and Cambridge additionally shows the screen is not always
  in score-display mode.

Conclusion: per-pod calibration + per-pod templates are MANDATORY, not
optional hardening; screen-mode detection (score vs session info) is a
new requirement found by this test. The template-matching approach
itself is unaffected - it is built per camera by design.

## Second clip ground truth + feature observability (2026-11-25, W99)

ppperf.observe extracts per-frame motion features: moving-pixel area,
motion centroid (player-position proxy), centroid speed. Hand-labeled
windows, measured on both clips:

| Window | Clip | Mean area | Centroid |
| --- | --- | --- | --- |
| rally 6.9-8.5s | sample | 17.9k | (0.25, 0.49) near-player side |
| candidate window 14.4-17.5s (walking/ready) | sample | 12.6k | (0.23, 0.46) |
| walking 22.3-22.9s | sample | 11.6k | (0.40, 0.46) |
| idle 12.8-14.3s | sample | 1.5k | - |
| rally 2-8s | W99 | 15.6k | (0.56, 0.61) |
| rally 10-14s | W99 | 12.4k | (0.47, 0.58) |
| walking 23.7-25.9s | W99 | 30.8k | (0.47, 0.70) close to camera |

Measured findings:
- Area separates ACTIVITY from IDLE robustly (8-20x on both clips).
- Area does NOT separate rally from walking universally: on the sample,
  rally > walking; on W99, walking (near player close to camera) is 2x
  the rally area. No universal threshold exists; per-clip normalization
  or player-gating is required. Honest negative result.
- Motion centroid sits plausibly on the active player's side in all
  labeled windows on both clips - a working gross position proxy.
- W99 score flip 0->1 detected at t=8.0s with a hand-placed zone and
  verified against crops (0-0 at t=7, 0-1 at t=9 and t=20): the
  change-detector generalizes across pod layouts once the zone is
  calibrated; the zone does not.
- The W99 "0 2" seen in overview tiles is the games counter, not the
  score; only one point flip exists in this clip.

What the mistake engine can observe today (measured): point events with
winner side and UNVERIFIED candidate clip windows, activity-vs-idle,
gross player position proxy. What it cannot: ball in play, paddle angle, spin, contact,
footwork detail, rally-vs-walking from area alone.

Known gaps, stated not hidden: template library covers digits {1,2,3,8}
from ONE camera and two scores; walking-vs-rally discrimination needs
player-position gating; cross-pod testing DONE (above): geometry and layout do not transfer;
per-pod calibration is mandatory. Broadcast footage (WTT/ITTF YouTube,
side angle, score overlay graphics) is a different domain again and
cannot validate this pipeline.

## MVP definition (testable)

1. the user sends a replay link (quick replay $0.50 works from the table
   button regardless of his Android phone; custom replay is officially
   iOS-only, Android support unverified).
2. `ppperf.replay` downloads the MP4. (works today)
3. `ppperf.rally` + `ppperf.scoretm` produce the point timeline:
   scoreboard flips mark points with winner side, motion proposes
   UNVERIFIED candidate windows. (works on the sample clip, one camera,
   one score flip; window validation still open. Noted 2026-11-28:
   `rally.analyze` watches the RIGHT score zone only, so points won by
   the left side are never detected, and it does not call `scoretm`, so
   a flip is any pixel change in that zone, not a checked +1.)
4. Video is cut into per-point clips around each point event. (demo:
   point-clip-18to13.mp4, cut 13.9-18.4s. Corrected 2026-11-28: this line
   used to say the cut "matches ground truth". It does not. Per the
   corrections above, that window shows walking/ready, and the exchange
   the 12 -> 13 flip scored is at ~6.9-8.9s. No validated point clip
   exists for the sample.)
5. `ppperf.diagnose` turns each point event into a diagnosis:
   observable facts, labeled hypotheses (never detections), a drill
   recommendation, and confidence/abstention; recurring patterns roll up
   into practice priorities. (prototype; runs on the sample clip)
6. `ppperf.matchlog` + `ppperf.coach` add score-pattern reads once a
   full match of points exists. Credibility gate before any claim:
   docs/validation-plan.md. Commercial paths: docs/monetization.md.

Deliverable shape: a private File with the point timeline, clip links
and coaching reads. No account signup, upload or purchase is part of
the pipeline; PongLens remains an optional, approval-gated add-on.
