# Model test 2026-11-26: first clean run on the user's own footage

## Authorization and provenance

User instruction (WhatsApp, 2026-11-25 23:51-23:52): "Just use my pingpong videos
in photos or online ones" / "Or pingpod posts". Main's routing: Photos first;
distinguish user authorization from footage rights; keep personal prototype
analysis distinct from commercial reuse/publication.

Footage located in the user's own Google Photos library (search "ping pong"), via his
signed-in account in the cloud browser. Three provenance classes found:

1. **PingPod replays the user saved to Photos** (watermarked "PINGPOD x TT-SMASHCITY.COM",
   elevated fixed camera, wall scoreboard): e.g. 2026-05-30 22:20 (0:27),
   2026-10-04 (0:25), 2026-10-20 (24:00, 11:00). PingPod ToS: replays stay
   PingPod property, personal use only. One-off personal analysis of his own
   saved replays is the most defensible use (docs/model-test-2026-11-25.md);
   productized/repeated ingest and commercial reuse remain gated.
2. **the user's own phone recordings at a venue event** (portrait, handheld):
   2026-10-06 ~19:55 cluster (0:03-0:32). His own recording; other players and
   audience identifiable - internal analysis only, never publish.
3. **Screen recordings** (e.g. 2026-11-22, a dating-profile screen recording
   containing an embedded PingPod clip): not usable as footage.

Downloads used Google Photos' own Download action on his items; no PingPod
platform access occurred.

## Run 1 (CLEAN: fresh chat, frozen neutral prompt, complete point)

- Clip: point-2026-05-30-game2-p1.mp4, 6.0s, cut (ffmpeg -c copy, no re-encode)
  from source 17.5-23.5s of user-photos-2026-05-30-2220.mp4 (provenance class 1,
  PingPod replay saved by the user, 1920x1080).
- Point: second game, played at score 0-1; serve at clip ~1.5s; decided by
  clip ~5s; the scoreboard's 0-1 -> 0-2 update falls after the clip ends.
- Model surface: the user's own gemini.google.com web chat ("Neon" model picker
  setting, Personal Intelligence toggle OFF for this chat). NO API key, no spend.
- Chat: https://gemini.google.com/app/44b4b84d278e778d (fresh, titled
  "Table Tennis Rally Analysis"). Proof screenshot attached to the report.
- Prompt: POINT_REVIEW verbatim from ppperf/evalprompts.py (neutral-v1).
  No prior context, no challenge framing - fixes both run-2 confounds from
  docs/model-test-2026-11-25.md.

### Response summary (verbatim text captured to this repo's history via report)

1. Moment-by-moment with per-shot timestamps (serve, backhand return,
   third-ball high arc, forehand smash, off-balance final shot).
2. Point ending: decided, won by the far player (all black) ~0:04.7-0:05.2.
   The response explicitly separated DIRECTLY VISIBLE facts (smash lands on
   near side, off-balance contact, ball then untrackable) from INFERENCE
   (return went long/out), and stated the exact miss (long vs wide) CANNOT be
   confirmed from the footage. Scoreboard does not update in-clip for this point.
3. Advice: near player (grey) - stance/recovery, with specific footage citations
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

- The 2026-10-06 portrait clip (32s) was checked for a second run: it ends
  mid-rally, no complete point; not used.
- The source video contains a second point (~source 24-28s) but it is cut off
  by the end of the saved replay; not used.
- Scoreboard flips are button-press markers with unknown lag here; the flip at
  clip start reflects the PREVIOUS point, as the model correctly described.
- Which player is the user is not verified from footage; labels stay near/far.
- Commercial reuse, publication, and productized ingest of PingPod replays stay
  gated (PingPod property, personal use only). This run was one-off personal
  prototype analysis of the user's own saved video, which he explicitly authorized.
