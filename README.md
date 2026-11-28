# pingpong-performance (review prototype)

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
- `ppperf.evalprompts` / `ppperf.claimcheck`: frozen neutral-v1 point-review prompt (the one the app ships) and an EXPERIMENTAL neutral-v2 candidate (boundaries may stay UNCERTAIN, [SEEN] vs [INFERRED] tags, coaching only when its support is visible). v2 has not been run on any model and is not validated. `claimcheck` only checks the FORM of a pasted v2 response; it cannot tell whether a claim is true.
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

## Reproducing the tests (clean checkout)
```
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
PYTHONPATH=. python3 -m pytest tests -q     # expected: 80 passed, 16 skipped
node --test jstests/core.test.js            # Node 22+; expected: 22 pass
sh scripts/make_synthetic_videos.sh /tmp/pp-syn   # needs ffmpeg
node scripts/e2e_app.js /tmp/pp-syn/main.mp4 /tmp/pp-syn/other.mp4 /tmp/pp-out   # needs Google Chrome; ~2 min; expected: 75 PASS, ALL PASSED
```
The 16 skips need withheld fixtures (PingPod replay page, rating-site data, scoreboard frame crops). What these tests cover: parsers, score/point logic, the review app's mechanics (marking, status, undo, session files, prompt text, unverified labels). The e2e runs on synthetic test-pattern video, so it checks the app UI only. Nothing here validates a vision model, coaching quality or point-winner detection; no model output is bundled as evidence. Findings from real footage are in docs/ as tentative notes, with the footage withheld.

Integration notes and their verification status are in `docs/`.

## Local review app (app/index.html)
Open in Chrome. Use the practice card to score one observable cue across marked points and download a timestamped tally for the next session. [Try the saved practice card](examples/practice-card/) with its eight-second synthetic clip.
No backend, no model calls. Choose video, mark points, pick near/far (user claim), record status by hand
(draft/awaiting/failed/completed), paste a response (labelled USER-PASTED, UNVERIFIED). Tests: `node --test jstests/core.test.js`,
`node scripts/e2e_app.js VIDEO OTHER_VIDEO OUTDIR` (real headless Chrome). Limits: docs/app-limits.md. User guide: app/README.txt.

## What is not in this repo
Source videos, extracted frame sheets/crops (they show identifiable people at a PingPod venue), and saved third-party pages (PingPod, rating sites) are withheld. Tests that need those fixtures skip. Review notes in docs/ that cite frame sheets refer to files kept privately.
