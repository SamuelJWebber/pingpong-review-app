# HANDOFF: pingpong-review-app (2026-11-29)

## What this repo is
- `app/`: a video review page (`app/index.html`, desktop Chrome, no backend). By hand,
  plus optional model reviews from time-stamped frame sheets (from PR #2).
- `ppperf/`: Python analytics (parsers, score/point logic, review state, reports).
- Read CLAUDE.md first: public-repo rules, what agents must never run.

## Tests (main after PR #1, PR #2 and the cleanup branch, 2026-11-29)
- `PYTHONPATH=. python3 -m pytest tests -q`: 105 passed, 12 skipped
- `node --test jstests/*.test.js`: 54 pass
- e2e (`scripts/e2e_app.js`, synthetic video, port 9444): 180 PASS, ALL PASSED
- CI: `.github/workflows/tests.yml` runs pytest and node on push and PR (no e2e).

## Done on 2026-11-29 (work orders WO-1, WO-2, WO-4)
- Personal specifics in docs, fixtures and tests replaced with neutral labels
  (replay A, replay B, phone clip C; chat links read "private"). Findings unchanged.
- `.gitignore` blocks media and personal session outputs (exception: the synthetic demo clip).
- CLAUDE.md and AGENTS.md (identical) added.
- PR #1 (ChatGPT, practice card) and PR #2 (Claude, model reviews) reviewed and merged
  with merge commits, in that order, on Sam's yes.
  - Per-head results: PR #1 80 passed/16 skipped, node 22, e2e 75 PASS.
    PR #2 105/12, node 54, e2e 180 PASS.
  - Review of PR #2: model text reaches innerHTML only through `esc()` (spot check);
    the hosted path asks `window.claude` sample with images.
- Old commits and PR refs still hold the removed text. Sam chose to make the repo
  private (pending: see Open).

## Open
- (a) Own API key stored in localStorage `pp-model-v1` (app/providers.js); other
  file:// pages can read it. Fix in progress on branch claude/work-orders-2026-11-29.
- (b) `window.PP_AUTO_DIALOG` (app/ui.js) answers the consent dialog that sends frames.
  It is meant for tests only; any script in the page can set it.
- (c) Cost: consent once per provider per page load; "Review all" sends up to 12
  points of up to 8 images each at max_tokens 4096, with no count or cost shown first.
- (d) Default model ids have never been called live.
- Repo visibility change to private.

## Private material
- Footage, frame sheets and the source list live in Sam's Drive (PRIVATE-MANIFEST.md).

## Next
- WO-3: next-session guide plus private hosted page (before Dec 14).

## Unverified
- No real model call; no real footage through the app; no phone test;
  the 7-video quality gate has not been run.
