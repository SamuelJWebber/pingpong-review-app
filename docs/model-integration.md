# Existing-model feasibility for the coaching layer (2026-11-25)

the user's framing: the product is presentation/template/upload ease on top
of an existing multimodal model, not a new model. Assessment of what
that means for this codebase.

## What the pipeline already produces for a model

The integration point exists: ppperf.rally cuts per-point clips with
winner side and boundaries (verified on 2 clips), ppperf.report renders
the per-point schema with the cause/drill slots clearly marked. A
multimodal model would receive each point clip plus a structured prompt
and fill the currently-MOCKED slots.

## What is NOT established

- No multimodal video model has been run on these clips in this
  project. No API access or credentials exist in the current
  environment, and buying access needs the user's approval. Feasibility
  (quality at this camera angle, cost per match, latency) is therefore
  UNKNOWN, not assumed.
- Whether a general video model can attribute point causes from
  PingPod's fixed wide angle is an open empirical question; the camera
  limits measured here (ball a few px, contact/spin not resolvable)
  apply to any model reading the same pixels.
- Vendor claims by Liimba/SportArc that AI feedback works are
  marketing; we have seen no published validation from them either.

## Cheapest honest test (needs the user's go-ahead, no spend yet)

1. Take 3-5 already-cut point clips from the public sample/W99 clips.
2. the user (or a coach friend) labels what actually ended each point.
3. Run the clips past a consumer multimodal tool the user already has
   (e.g. a chat app that accepts video) with the report's prompt
   template; compare labels.
4. Only if that shows signal: evaluate API models properly, then wire
   the best one into the MOCKED slots behind the validation plan.

Until step 3 shows signal, the report's cause/drill slots stay MOCKED.

## Update 2026-11-28: the app can now ask a model

The "integration point" above is built, in the browser app rather than in
the Python report: `app/` captures still frames of a marked point, sends
them with the `frames-v1` prompt, checks the reply's form and stores it
unverified (see app/README.txt and docs/app-limits.md). It can use Claude
through a hosted page, or the user's own key for Anthropic, Gemini or an
OpenAI-compatible endpoint.

What that changes: step 3 of "Cheapest honest test" no longer needs a
chat window and copy-and-paste. What it does not change: everything under
"What is NOT established". No model has been called from the app yet, cost
and latency are still unmeasured, and whether a model can attribute
anything useful from this camera is still an open question. The MOCKED
slots in `ppperf.report` stay mocked.
