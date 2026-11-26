"""Frozen NEUTRAL prompts for the clean held-out evaluation.

One of the two pilot confounds (docs/model-test-2026-11-25.md, CONFOUND)
was leading prompt wording: the run-2 prompt challenged the earlier
advice and may have produced the self-correction by pressure rather
than by clip context. These templates are the fix: frozen, versioned,
and mechanically checked for leading content (see
tests/test_evalprompts.py). Change them only by bumping PROMPT_VERSION
and recording why.

Design rules:
- no hypotheses, no prior answers, no "is X actually right?" framing;
- the abstention instruction is symmetric: it must be as easy to say
  "cannot be determined" as to commit;
- no player-side assumptions beyond camera position.

LIMITATION (recorded 2026-11-25, per review): the LEADING_TERMS
check below is a REGRESSION GUARD, not proof that these prompts are
neutral. Blacklisting words cannot detect framing effects, ordering
effects, or subtle priming. Neutrality is a design judgment this
mechanism only protects from known-bad edits.
"""

PROMPT_VERSION = "neutral-v1"

POINT_REVIEW = (
    "You are reviewing a table tennis clip from a fixed camera. "
    "1) Describe what happens, moment by moment. "
    "2) If the clip contains a decided point and you can determine how "
    "it ended from the footage, state when and how. If you cannot "
    "determine it, say so explicitly. "
    "3) Based only on what is visible, state the one thing each player "
    "would most benefit from working on. If the footage does not show "
    "enough to say for either player, say so explicitly."
)

SEGMENTATION_CHECK = (
    "You are reviewing a table tennis clip from a fixed camera. "
    "List the start and end times of every distinct exchange in which "
    "the ball is being played back and forth, and of every stretch in "
    "which no ball is in play (walking, retrieving, standing). "
    "If the ball cannot be seen clearly enough to tell, say so "
    "explicitly rather than inferring from player movement."
)

# Words that would make a prompt leading in this product context. The
# test suite asserts none appear in any frozen template.
LEADING_TERMS = (
    "recover", "recovery", "actually", "challenge", "better advice",
    "something else", "mistake", "error prone", "weakness", "bad",
    "correct coaching", "right coaching",
)


def templates() -> dict[str, str]:
    """The frozen set, keyed by task."""
    return {
        "point_review": POINT_REVIEW,
        "segmentation_check": SEGMENTATION_CHECK,
    }
