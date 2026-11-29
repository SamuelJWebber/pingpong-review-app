# pingpong-review-app: rules for agents

This repo is PUBLIC. Everything committed here, including history, is visible to anyone.

## Never commit
- video, frames, crops, screenshots, or saved third-party pages
- rating-site exports
- quoted private messages, chat links, or photo-library or account details
- dates or times of Sam's playing sessions
- names, clothing or appearance of people in his footage (write "near player" / "far player")

Private material stays in Sam's Drive (see PRIVATE-MANIFEST.md there), never here.
Examples and tests use synthetic ffmpeg video only (scripts/make_synthetic_videos.sh).
.gitignore blocks media and session outputs; do not force-add around it.

## Never run
- `ppperf.replay` or `ppperf.spindex`: they fetch live from third-party sites (Sam's manual use only).
- any model API, or the hosted Claude (`window.claude`), from an agent session.

## Tests
- `PYTHONPATH=. python3 -m pytest tests -q` (main after PR #2, 2026-11-29: 105 passed, 12 skipped;
  the skips need withheld fixtures)
- `node --test jstests/*.test.js` (main: 54 pass)
- Browser e2e: `sh scripts/make_synthetic_videos.sh DIR` then
  `node scripts/e2e_app.js DIR/main.mp4 DIR/other.mp4 OUTDIR`.
  Needs google-chrome and ffmpeg, uses port 9444: run one e2e at a time.

## Workflow
- Work on a branch. Merging to main needs Sam's own yes.
- Rewrite HANDOFF.md every session (never append; under 150 lines).
