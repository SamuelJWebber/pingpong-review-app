# Model test 2026-11-26: first clean run on the user's own footage

## Authorization and provenance

Sam authorized a one-off personal analysis of his own saved videos (2026-11-25).
Keep personal prototype analysis distinct from commercial reuse or publication.

Sources: PingPod replays he saved and his own phone clips; the list is kept
privately (Drive PRIVATE-MANIFEST.md). PingPod ToS: replays stay PingPod property,
personal use only (docs/model-test-2026-11-25.md); productized/repeated ingest
and commercial reuse remain gated. Own phone clips show other identifiable
people: internal analysis only, never publish.

## Run 1 (CLEAN: fresh chat, frozen neutral prompt, complete point)

- Clip: clip-A1.mp4, 6.0s, cut (ffmpeg -c copy, no re-encode)
  from source 17.5-23.5s of replay A (a PingPod replay saved by the user, 1920x1080).
- Point: second game, played at score 0-1; serve at clip ~1.5s; decided by
  clip ~5s; the scoreboard's 0-1 -> 0-2 update falls after the clip ends.
- Model surface: the user's own gemini.google.com web chat ("Neon" model picker
  setting, Personal Intelligence toggle OFF for this chat). NO API key, no spend.
- Chat: private chat (fresh, titled
  "Table Tennis Rally Analysis"). Proof screenshot attached to the report.
- Prompt: POINT_REVIEW verbatim from ppperf/evalprompts.py (neutral-v1).
  No prior context, no challenge framing - fixes both run-2 confounds from
  docs/model-test-2026-11-25.md.

### Response summary (verbatim text captured to this repo's history via report)

1. Moment-by-moment with per-shot timestamps (serve, backhand return,
   third-ball high arc, forehand smash, off-balance final shot).
2. Point ending: decided, won by the far player ~0:04.7-0:05.2.
   The response explicitly separated DIRECTLY VISIBLE facts (smash lands on
   near side, off-balance contact, ball then untrackable) from INFERENCE
   (return went long/out), and stated the exact miss (long vs wide) CANNOT be
   confirmed from the footage. Scoreboard does not update in-clip for this point.
3. Advice: near player - stance/recovery, with specific footage citations
   (upright, flat-footed, frozen follow-through 0:03.2-0:04.1). Far player -
   explicit abstention: "The footage does not show enough to say" (only two
   uncontested shots visible).

### Verification against ground truth (frames extracted locally)

- Scoreboard claim CHECKED: response said "at 0:00.25 the wall scoreboard
  updates from 0-0 to 0-1 (reflecting the previous point)". Frame crops at
  source 17.50/17.75 show 0-0; 18.00 shows 0-1. CONFIRMED CORRECT - but note
  this verifies only the PREVIOUS-point marker timing. It is not evidence
  that the response's call of THIS point's winner is correct; the scoreboard
  update for this point falls after the clip ends, and outcome correctness
  remains unverified pending independent (coach) truth.
- Rally structure as described by the model is FIVE strokes (serve, backhand
  return, third-ball forehand, smash, final off-balance shot); consistent
  with source frames at the stated times, serve ~1.5s, decided ~5s.
- No fabricated claims found on the checks performed. This is one point; no
  accuracy rate can be claimed.

### Notes / limits

- Phone clip C (portrait, 32s) was checked for a second run: it ends
  mid-rally, no complete point; not used.
- The source video contains a second point (~source 24-28s) but it is cut off
  by the end of the saved replay; not used.
- Scoreboard flips are button-press markers with unknown lag here; the flip at
  clip start reflects the PREVIOUS point, as the model correctly described.
- Which player is the user is not verified from footage; labels stay near/far.
- Commercial reuse, publication, and productized ingest of PingPod replays stay
  gated (PingPod property, personal use only). This run was one-off personal
  prototype analysis of the user's own saved video, which he explicitly authorized.
