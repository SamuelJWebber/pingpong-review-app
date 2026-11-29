# Model test 2026-11-26 (late night): multi-point clean runs on the Oct 20 session

## Source and authorization

Same authorization as docs/model-test-2026-11-26.md (the user 2026-11-25 23:51:
"use my pingpong videos in photos"; personal prototype analysis only).
Source: user-photos-2026-10-20-24min.mp4 (1920x1080, 30fps, 1440.1s),
a PingPod replay (watermarked PINGPOD x TT-SMASHCITY.COM) the user saved to his
Google Photos - provenance class 1 (PingPod property, personal use only),
downloaded via Photos' own Download action. No PingPod platform access.

## Point segmentation (grounded, not model-derived)

Candidate points were found by motion-burst detection on the play-area crop
(1fps frame diffs), then each boundary was verified against 1-2fps frame
grids. The wall scoreboard (blue screen, center-right of frame at this venue)
was read from full-res crops at each boundary:

| clip | source window (s) | serve ~ | decided ~ | board at start | board after | notes |
|------|-------------------|---------|-----------|----------------|-------------|-------|
| p1 | 852-862.5 | 854.5 | 860 | 5-7 (games 0-2) | 7-7 by 866 | two left-side points landed 849-866; per-point attribution unverified (delayed markers) |
| p2 | 866-878 | ~869-871 | ~874-875 | 7-7 | 7-8 by 878 | one right-side point |
| p3 | 1309-1321 | ~1312-13 | ~1317 | 4-2 (games 2-2) | 4-3 by 1322 | one right-side point |
| p4 | 1322-1334 | ~1326-27 | ~1331 | 4-3 | 4-4 by 1334 | one right-side point |
| p5 | 1392-1399 | ~1393.5-94 | ~1397.5 | 5-5 | 7-5 by 1400 | second of two left-side points in 1387-1400 |
| p6 | 1401.5-1410.5 | ~1402.5-03 | ~1408.5 | 7-5 | still 7-5 at 1412 | marker for this point not yet posted 3.5s after decision - direct live evidence of scoreboard lag |

Scoreboard caveat (carried from run 1, now directly observed): flips are
delayed button-press markers of the PREVIOUS point. p6's marker had not
posted 3.5s after the rally ended. No outcome claim below rests on marker
timing alone.

Which player is the user remains unverified; labels stay near/far (or clothing).

## CORRECTION LOG (2026-11-26 03:3x, after 4-6 fps review)
The table above was built from 1-2 fps grids. It is NOT verified as "six complete points". At 6 fps (docs/proof-oct20/hd_*.jpg, details in
docs/point-review-2026-11-26-oct20.md) the serve and end times differ for some clips:
- p4: a serve-like toss and contact is at clip ~0.5-0.7s (source ~1322.6), and the near player stops playing and lowers the paddle by clip ~4.0.
  The table's "serve ~1326-27 / decided ~1331" is NOT supported for p4. The clip may hold one point in its first ~4s plus dead time (ball retrieval ~5-6s)
  and possibly a second serve later (not checked at dense fps). Treat p4 as "one point at the start plus unverified remainder".
- p5: serve toss at clip ~2.7-3.2 (source ~1394.7-1395.2), later than the table's ~1393.5-94. End of rallying ~clip 4.8-5.0 (source ~1397), consistent with the table to within about 0.5s.
- p3: first ball contact at clip ~3.0-3.5 (consistent with the table), last near stroke at ~6.5, paddle lowered 6.8 (table: ~1317 = clip 8, roughly consistent).
- p1: last dense-checked stroke ~6.5, near paddle lowered 7.0 (table ~860 = clip 8; an earlier version of this line said ~1360, a typo, fixed 2026-11-28). The start 0-4s was not checked at dense fps.
- p2 and p6 were not checked at dense fps. Their "complete point" status is unverified. The earlier statement that p2/p4/p6 "start mid-rally" is withdrawn for p4 and unverified for p2/p6.
Net: "six complete points" is withdrawn. Status: p3, p4 (first ~4s) and p5 contain a serve-to-end sequence per dense frames. p1, p2, p6 unverified.
The ball-retrieval-implies-loser inference in the first review is withdrawn. No winner is inferred anywhere.

## Runs

(Results appended per run as they complete.)

### Run attempts (all 2026-11-26 overnight, the user's own Gemini web chat, neutral-v1 POINT_REVIEW verbatim, Personal Intelligence OFF)

| attempt | clip | result |
|---------|------|--------|
| p1 full-res | 852-862.5s, 1920x1080, 2.9 MB | upload reached 99%, then reset after ~6 min. No response. |
| p1s | same window, 960x540, 0.68 MB | uploaded cleanly (chip 0:11). "Analyzing" for 21+ min, no response text. |
| p5s | 1392-1399.5s, 640x360, 0.18 MB | uploaded cleanly (chip 0:08). Response was a generic "I seem to be encountering an error". No review text. |

Completed Oct 20 reviews: 0. No model claims exist for these points, so none were verified.
Cause is unestablished (hypotheses only: clip length/size, provider-side load). The May 30 6s VP9 clip did answer in an earlier run.
Segmentation table above is my own visual reading, independent of any model.
