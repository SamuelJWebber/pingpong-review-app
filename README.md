# pingpong-performance

Performance analytics for the user's table tennis: ratings, match scores, and
PingPod replay video, turned into numbers and score-pattern coaching reads.

Modules:

- `ppperf.spindex`: client + parser for the public SPINDEX ratings API
  (spindex.mltt.com). Rated PingPod play is
  opt-in per reservation and needs both players SPINDEX-linked
  (PodPlay integration, Oct 2026).
- `ppperf.replay`: parses a PingPod replay share page into the direct MP4
  reference (verified downloadable, no auth). This is the user-export leg
  of the video pipeline: Custom Replay ordered in the PingPod iOS app ->
  share link -> MP4 -> analysis (PongLens) or charting (DataTT).
- `ppperf.report`: HTML match-review prototype; every section labeled
  ACTUAL (pipeline-measured) or MOCKED (fixed placeholder, not from
  footage). UI/schema prototype, not a coaching claim.
- `ppperf.diagnose`: the product workflow - point events become per-point
  diagnoses (observable facts, labeled hypotheses, drill recommendation,
  confidence/abstention) and aggregate practice priorities. Validated on
  one hand-labeled point; coach-labeling gate in docs/validation-plan.md.
- `ppperf.rally`: point-event detection on replay video - scoreboard digit
  flips mark points with winner side, motion energy sets clip boundaries
  (scoreboard flips lag the stroke; clips cut around preceding motion).
- `ppperf.scoretm`: digit template-matching score reader; reads both
  fixture panels exactly. This is the product path for scores.
- `ppperf.scoreboard`: EXPERIMENTAL scaffold reading the in-frame PingPod
  scoreboard from replay video (per-camera calibration + OCR + point
  timeline). Measured limits in docs/video-first-mvp.md; reliable reads
  need template matching, the next iteration.
- `ppperf.matchlog`: point-sequence analytics. Turns an ordered winner
  sequence + first server into serve/receive splits, scoring runs,
  comebacks and deuce record, using the standard 2-serve/deuce-1-serve
  rotation.
- `ppperf.coach`: rule-based score-pattern reads with evidence attached
  (serve leak, receive leak, serve/receive imbalance, deuce record,
  blown leads, opponent runs). Framing contract: score-pattern only;
  technique causes need video/charting evidence on top.

Run CLIs (live fetches are manual only):

```
PYTHONPATH=. python3 -m ppperf.spindex --player <spindex id>
PYTHONPATH=. python3 -m ppperf.replay --url 'https://app.pingpod.com/replays/<uuid>'
PYTHONPATH=. python3 -m ppperf.coach --games 'AABBAABBAABAAABAA,A;BBBBBBBBBBB,B' --player A
```

Tests run offline on saved fixtures: `python3 -m pytest tests -q`.

Integration routes, with verification status and sources:
the notes in `docs/`.

## Local review app (app/index.html)
Open in Chrome. No backend, no model calls. Choose video, mark points, pick near/far (user claim), record status by hand
(draft/awaiting/failed/completed), paste a response (labelled USER-PASTED, UNVERIFIED). Tests: `node --test jstests/core.test.js`,
`node scripts/e2e_app.js VIDEO OTHER_VIDEO OUTDIR` (real headless Chrome). Limits: docs/app-limits.md. User guide: app/README.txt.

## What is not in this repo
Source videos, extracted frame sheets/crops (they show identifiable people at a PingPod venue), and saved third-party pages (PingPod, rating sites) are withheld. Tests that need those fixtures skip. Review notes in docs/ that cite frame sheets refer to files kept privately.
