# Evaluation design: does existing-model coaching actually work?

Drafted 2026-11-25 after the two-run Gemini pilot
(docs/model-test-2026-11-25.md). The pilot showed promise and one
confound; this is the clean design that would settle the question.
Nothing here runs until the rights gates at the bottom are grounded.

## Question

Can a hosted multimodal model, given PingPod replay clips, produce
point reviews a qualified coach judges as accurate and useful, at a
cost and latency a consumer product can carry?

## Why the pilot does not answer it

- Two clips, one point, one model, one prompt style.
- Run 2 was leading: same chat as Run 1, and Q4 explicitly challenged
  the earlier advice. The observed self-correction is confounded by
  prompt pressure (see the CONFOUND section of the pilot doc).

## Design

### Material

- 20-40 scored points from the user's OWN replays (rights gate below),
  spanning: quick points, long rallies, points won by winner quality
  vs lost by error, both players' perspectives. This is a PILOT size:
  it sizes uncertainty and exposes failure modes; it does not
  establish accuracy guarantees. Points must come from MULTIPLE
  INDEPENDENT matches, not one session, so match-specific conditions
  (camera, lighting, styles) are represented.
- For each point, two cuts: the pipeline's candidate window and a
  full-context cut (serve to ball-dead plus ~1s margins). This tests
  segmentation quality and model robustness to it in one design.

### Ground truth

- A qualified coach (not the user, not his memory of the point) labels each
  point: what ended it, the one thing each player should work on, and
  which moments were actually decisive.
- Two independent labelers where budget allows; inter-rater agreement
  is REQUIRED and reported, not optional. Coaching truth is judgment,
  so agreement is part of the result, not a nuisance. Points the
  coaches disagree on are reported as their own class, not silently
  resolved.

### Procedure

- Fresh chat per clip (no shared context). Neutral prompt wording,
  frozen in advance: describe, what ended the point if determinable,
  what should each player work on, abstain explicitly when
  undeterminable. No hints about hypotheses or prior answers.
- Blind scoring: the coach rates model outputs without knowing which
  cut or run produced them, against the rubric below.

### Metrics

1. Factual accuracy: fraction of the model's moment-by-moment claims
   the coach confirms. (In the pilot, verifiable claims were right,
   n=2, no accuracy claim made.)
2. Abstention calibration: when the coach says the ending is
   determinable, does the model determine it; when indeterminate,
   does it abstain. Both error directions matter: hallucinated
   certainty and useless hedging.
3. Advice appropriateness: coach rates the top coaching point as
   right / defensible / wrong, and whether it matches what they would
   prioritize.
4. Segmentation sensitivity: same metrics on pipeline-cut vs
   full-context cuts. The pilot suggests this gap is large; that is
   the number that sizes how good our point segmentation must be.
5. Cost and latency per match: measured, not estimated - tokens or
   seconds of video per point, price per analyzed match, turnaround
   time. Recorded as a product criterion (per the user's local-model
   question: compare hosted vs local candidates on the SAME clips and
   rubric later; no hardware purchase, no imagined numbers).

### Decision rule (PROPOSAL, pre-registered, not a validated business gate)

These thresholds are a starting proposal for discussion, not a
validated gate. Every metric is reported PER CLASS (point type) WITH
UNCERTAINTY intervals - a 20-40 point pilot produces wide intervals,
and the honest output may be "indeterminate, need more data".

Proposal: proceed past prototype only if, on full-context cuts,
lower-bound factual accuracy clears ~90% of verifiable claims,
hallucinated-certainty errors are RARE (counted and reported with
uncertainty; zero is never promised or required), and advice is rated
right-or-defensible on a clear majority of points in every class.
Anything less, and the product is a novelty viewer, not a coach, and
the pitch changes.

## Rights and access gates (must be grounded BEFORE any run)

- Footage: the user's own replays only. No other players' public sample
  footage; no further external uploads of it (per 2026-11-25 review).
- Even for the user's replays: footage remains PingPod property (ToS s8),
  use is personal (s1), automated ingest is prohibited (s119(v)), and
  building a competitive product via platform access is prohibited
  (s119(iv)). A one-off personal analysis is the most defensible
  reading; a repeated product-style evaluation should get PingPod's
  written OK first. No vendor contact has been made or is planned
  without the user's decision.
- Opponents in frame: their ToS consent covers PingPod's use, not
  ours. Keep footage private; never publish or showcase it.
- Model access: official API with a key (spend decision for the user, not
  assumed), with cost/latency logging from the first call.
- Coach labeling: paid or favor - the user's call; no outreach made.
- These gates are REAL BLOCKERS for any further model run. Until they
  are grounded, the only unblocked work is local: the evaluation
  harness, UI, and pipeline development on synthetic or licensed
  inputs. No further PingPod platform access for competitive build
  pending clarified authority (2026-11-25).
