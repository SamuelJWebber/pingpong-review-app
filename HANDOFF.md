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
  (181 with the key fix on the branch)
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
- (a) Own API key in localStorage `pp-model-v1`, readable by other file:// pages.
  FIXED on branch claude/work-orders-2026-11-29 (047559a), NOT yet on main: the key
  stays in memory unless "Remember keys on this computer" is ticked; keys stored by
  older versions are ignored. Branch: pytest 105/12, node 54, e2e 181 PASS.
  Merging it needs Sam's yes (asked 2026-11-29; he asked about the risks, no yes yet).
  Until it merges, do not type a key into the page opened from disk.
- (b) `window.PP_AUTO_DIALOG` (app/ui.js) answers the consent dialog that sends frames.
  It is meant for tests only; any script in the page can set it.
- (c) Cost: consent once per provider per page load; "Review all" sends up to 12
  points of up to 8 images each at max_tokens 4096, with no count or cost shown first.
- (d) Default model ids have never been called live.
- Repo visibility: Sam chose "make it private" (2026-11-29). No tool in the session
  could change it; Sam does it in GitHub Settings > General > Danger Zone. Once private,
  each CI run uses about 1 Actions minute of the 2,000 a month.

## Private material
- Footage, frame sheets and the source list live in Sam's Drive (PRIVATE-MANIFEST.md).

## WO-3 (2026-11-29): the next real session
- `docs/next-session.md` (on the branch, not on main: merging needs Sam's yes): from a
  saved replay to a receive-win count and a missed-return count, mapped onto the
  private Drive receive scorecard. Every button name and key was checked against main's
  app/index.html and app/ui.js.
- Private claude.ai artifact (owner-only; link in the Drive done file, never here),
  built from main's app/ (so without the key fix; the hosted page uses no key).
  Declares sample (images) and downloads. Changes made for the publish contract only:
  removed the doctype, html/head/body tags and the two meta tags (the host's skeleton
  supplies them). All 9 scripts resolve. Hosted review not yet seen live; Sam's first
  run is the test.

## Next
- Sam: one replay MP4, which player he is, 30 to 60 minutes, and a yes in the page's
  dialog if he wants Claude reviews.
- If the app on main changes, republish the artifact from the same scratch copy recipe.

## Unverified
- No real model call; no real footage through the app; no phone test;
  the 7-video quality gate has not been run.
