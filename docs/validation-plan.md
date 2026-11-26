# Validation plan: earning the right to make coaching claims

Written 2026-11-25. The diagnostic prototype (ppperf.diagnose) currently
rests on ONE hand-labeled point on ONE clip from ONE camera. That is
annotation of a prototype, not a validated model. This plan is the gate
before any accuracy or credibility claim, and before charging anyone.

## Ground truth protocol

1. Collect N matches of real footage (the user's replays once he supplies
   links, plus public replays for pipeline testing only). N = 10 is an
   ILLUSTRATIVE placeholder, not a validated sufficiency: the real N
   must come from per-class support in the cause taxonomy (each cause
   needs enough examples to measure agreement) and from the coach's
   own inter-rater consistency, decided before the study starts.
2. A qualified coach (not the user, not the developer) watches each point and
   assigns ONE primary cause from a fixed taxonomy, e.g.:
   serve error / receive error / third-ball error / rally unforced error
   / forced by opponent placement / forced by opponent spin / winner's
   outright winner / not determinable from footage.
3. The coach labels WITHOUT seeing the system's output (blind).
4. Holdout by MATCH: tune on some matches, report numbers only on
   matches neither the rules nor the thresholds have seen.

## Metrics that matter

- Coverage: fraction of points where the system gives a cause rather
  than abstaining. Low coverage with high precision beats the reverse.
- Precision on non-abstained points vs the coach's primary cause.
- Abstention calibration: when the footage genuinely can't show the
  cause (coach says "not determinable"), does the system abstain?
- Point-boundary quality: fraction of clips where the coach agrees the
  clip contains the whole point, nothing else.

## Pass bar before any external claim

Set BEFORE looking at holdout results. The numbers below are
ILLUSTRATIVE placeholders (90 / 70 / 80), not validated sufficiency:
fix the real bar with the coach based on per-class support, the
coach's own agreement rate on the taxonomy (the ceiling any system can
be measured against), and confidence intervals at the chosen N. If the
bar is missed, the honest product claim stays "clips + score facts +
generic review prompts".

## What is NOT claimed at any accuracy level

- A lost point is not automatically the player's mistake.
- Technique diagnosis (paddle angle, spin, contact mechanics) from
  PingPod's fixed wide 1080p camera: unproven, abstained by design.
- "Works 100%": the product must say when the footage can't support a
  diagnosis. That abstention is a feature, not a gap to paper over.
