# HANDOFF: pingpong-review-app (2026-11-29)

## What this repo is
- `app/`: a by-hand video review page (`app/index.html`, desktop Chrome, no backend).
- `ppperf/`: Python analytics (parsers, score/point logic, review state, reports).
- main: `fd84d1d`. Public repo: read CLAUDE.md first.

## Tests (main)
- `PYTHONPATH=. python3 -m pytest tests -q`: 80 passed, 16 skipped
- `node --test jstests/*.test.js`: 18 pass
- e2e: see CLAUDE.md (google-chrome, ffmpeg, port 9444, one at a time)

## Branch claude/work-orders-2026-11-29 (WO-PINGPONG-REVIEW-APP-1)
- Personal specifics in docs, fixtures and tests replaced with neutral labels
  (replay A, replay B, phone clip C; chat links read "private"). Findings unchanged.
- `.gitignore` blocks media and personal session outputs (exception: the synthetic demo clip).
- CLAUDE.md and AGENTS.md added. Not yet merged to main: needs Sam's yes.
- Old commits and PR refs still hold the removed text. Making the repo private,
  or a history purge, is Sam's call.

## Draft PRs
- PR #1 `codex/practice-cue-scorecard` (67aeb50, ChatGPT): practice card, session file v2.
- PR #2 `claude/finish-app` (b00215b, Claude): model reviews from frame sheets,
  point suggestions, practice plan, report, session file v3. Contains PR #1.
- Merge order: PR #1 by merge commit, then PR #2 by merge commit. A squash or
  rebase of PR #1 makes PR #2 conflict in 5 files.

## Model calls (PR #2 only, only on a Review click)
- 8 images per review, max_tokens 4096, 12 points per "Review all",
  consent once per provider per page load. No cost shown first.
- An own API key sits in localStorage `pp-model-v1`, which other file:// pages can read.

## Private material
- Footage, frame sheets and the source list live in Sam's Drive (PRIVATE-MANIFEST.md).

## Next
- WO-2: review PRs #1 and #2, run all suites incl. e2e, merge in order on Sam's yes.
- WO-3: next-session guide plus private hosted page (before Dec 14), after WO-2.
- WO-4: GitHub Actions for the unit tests.

## Unverified
- No real model call; no real footage through the app; no phone test;
  the 7-video quality gate has not been run.
