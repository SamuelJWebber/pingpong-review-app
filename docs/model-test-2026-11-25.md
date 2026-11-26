# Existing-model video test (2026-11-25)

First real inference test of the user's existing-model-first product thesis:
a commodity multimodal model reviewing PingPod replay clips. Ran on
the user's own signed-in gemini.google.com account (Pro tier). No new
account, no signup, no spend. Footage: the authorized PUBLIC sample
replay (East 86th, 2024-07-29). Chat (private to the user's account):
https://gemini.google.com/app/ee977a04418a9c3b

ALL MODEL OUTPUT BELOW IS UNVALIDATED: two clips, one model ("Neon"),
no coach ground truth. It is evidence about feasibility, not accuracy.

## Run 1: rally clip only (2.8s, 6.4-9.2s of the sample)

Prompt: coach persona; describe moment by moment; was a point played
and how did it end; single most important thing for the near player;
say explicitly when something cannot be determined.

Output summary: timestamped breakdown (lunge ~00:01.0, then stands
upright, drops paddle, walks off); read the scoreboard correctly
(18-12, verified); ABSTAINED on how the point ended because the clip
cuts off mid-flight; coaching point = "recover to ready position after
wide shots".

Cross-check: every detail we could independently verify at our frame
resolution was consistent (scoreboard, lunge timing, player positions).
Ball-visibility claims could not be verified from our contactsheets.
Do NOT over-claim: two checks passing is not "every detail right".

## Run 2: complete point with context (6s, 5.0-11.0s of the sample)

Same chat. Prompt: same four questions plus "at what time is the point
actually decided", "is the ball still in play when he stands upright",
and "is 'recover faster' actually the right coaching point, or is
something else the bigger issue?"

Output summary:
- Full sequence including the serve at 00:00 (Run 1's clip had missed
  it) and scoreboard 18-12 (correct again).
- Q2 (when decided): ABSTAINED with two explicit hypotheses - his
  lunge missed the table (point dead before her swing) OR it landed
  and her return was live. Cited table glare and frame rate as why the
  bounce can't be tracked.
- Q3 (ball live when he stood up): ABSTAINED - his relaxed posture
  and smile are consistent with knowing the point was dead, but the
  bounce can't be confirmed.
- Q4 (right coaching point?): SELF-CORRECTED Run 1's advice:
  "Not necessarily - with the full point visible, his post-serve
  stance and footwork are the clearer, more certain issue." If the
  lunge missed, recovery advice is moot; the verifiable priority is
  the flat-footed post-serve stance that forced the desperate lunge.

Assistant frame review agrees the distinction is genuinely
indeterminate at this camera angle: the ball ended at the left wall
(consistent with long) and the near player dodged (consistent with
on-target). The model's two-hypothesis abstention matches what a
careful human reviewer can say.

## CONFOUND (recorded 2026-11-25, per review)

Run 2 was NOT a clean independent context test. It ran in the SAME
chat as Run 1 (the model saw its own earlier answer) and its prompt
was leading: Q4 explicitly challenged the recovery advice ("is
'recover faster' actually the right coaching point, or is something
else the bigger issue?"). The self-correction may therefore reflect
prompt pressure and in-conversation consistency rather than clip
context alone. What Run 2 actually establishes: given the fuller clip
AND a challenge, the model produced differentiated, abstention-aware
reasoning. What it does NOT establish: that the model would give the
better advice on the full clip from a neutral prompt in a fresh chat.
That clean held-out comparison is part of docs/evaluation-design.md.

## Findings for the product

1. Advice quality depends materially on CLIP COMPLETENESS. The same
   model gave different coaching points on the cut clip vs the full
   point, and corrected itself when given context. Point segmentation
   (our pipeline's job) is not plumbing, it is the product's accuracy
   bottleneck: a clip cut around the wrong window produces confident,
   plausible, WRONG coaching.
2. The model abstains where footage is indeterminate (both runs).
   This is the behavior a coaching product needs; it survived prompt
   pressure to commit.
3. Automation mechanics on gemini.google.com: the composer accepts
   video, but the file input is hidden and Drive-attach delivered a
   video the loader could not read ("no visual data"). A real product
   needs the official Gemini API (key required; cost NOT yet measured)
   or manual upload. Do not claim the UI path is productizable.
4. Cost and latency per match are UNMEASURED. They are a future
   product criterion to evaluate with real numbers (tokens/seconds of
   video per match, price per analysis, turnaround), not to estimate
   from imagination.

## Rights basis for the sample footage (researched 2026-11-25)

Sources: https://pingpod.com/terms-of-service/ and
https://pingpod.com/privacy-policy/ (both fetched this date).

- A public replay share link means the clip is VIEWABLE, not licensed.
  ToS section 8: downloaded content is "for its intended purposes only
  and remains at all times the property of PingPod"; copying, adapting
  or distributing is prohibited except as expressly permitted.
- ToS section 10: "Any use of materials on the PingPod Platform other
  than as permitted in these Terms including reproduction,
  modification, distribution, or republication, without prior written
  permission of PingPod is absolutely prohibited."
- The recorded players consented (ToS section 4) to PingPod's own use
  of recordings; that consent does not extend to third parties.

Conclusion: there is NO rights basis for reusing others' public
replays in a product beyond local prototype testing, and even that is
not expressly permitted. Public does not equal reusable. Per review
(2026-11-25): NO further external uploads or reuse of the other-players'
sample footage until license/consent is grounded.

Own-replay scope (what the user's authorization would and would NOT settle):

- Replays are recorded BY PingPod and stay PingPod property (s8:
  downloaded content "remains at all times the property of PingPod",
  provided "for its intended purposes only"). They are NOT "User
  Content" under s9, so the user gets no ownership stake there.
- The Services are licensed for "sole, personal use and not for
  commercial purposes" (s1). A user downloading his own replay and
  having it analyzed for his own coaching plausibly fits personal use;
  a commercial service processing many users' replays does not, on
  this text.
- s119 prohibits accessing the Platform "in order to build a
  competitive product or service" and prohibits automated
  spiders/bots/scripts - so pipeline-style automated ingest of replays
  needs PingPod's written permission regardless of whose footage it is.
- Other players in the frame consented to PINGPOD's use of recordings
  (s4), not to redistribution or third-party processing; their
  likenesses travel with every replay.

Net: user authorization does NOT settle PingPod IP or other players'
privacy. Personal one-off analysis of the user's own replay is the most
defensible use; anything productized needs PingPod's written
permission or partnership first.
