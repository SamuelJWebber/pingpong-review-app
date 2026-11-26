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


# ---------------------------------------------------------------------------
# neutral-v2 (2026-11-26). v1 above is preserved unchanged and stays the
# prompt the review app ships. v2 is a CANDIDATE, not yet run on any model.
# Why: the first consumer-app run on a private test clip (audited by hand against its frames) produced a serve/toss at a
# specific time that the frames did not show, a pickup that did not happen,
# and coaching that rested on unseen stroke detail. v2 asks the model to
# (a) leave clip boundaries UNCERTAIN, (b) tag what is visible separately
# from what depends on the ball, and (c) give no coaching when its support
# is not visible. It does not make a model see better; it only makes
# unsupported claims easier to spot (see ppperf/claimcheck.py).
# ---------------------------------------------------------------------------
PROMPT_VERSION_V2 = "neutral-v2"

POINT_REVIEW_V2 = (
    "You are reviewing a table tennis clip from a fixed camera. The ball "
    "is small and may not be visible. Give times in seconds from the "
    "start of this clip. "
    "1) Clip boundaries. Say whether the clip appears to start at the "
    "beginning of a point, in the middle of an exchange, or between "
    "points, and the same for the end. If you cannot tell, write "
    "UNCERTAIN for that boundary instead of choosing. "
    "2) Moment by moment. Start each line with an approximate time range "
    "and a tag. Use [SEEN] for what is directly visible: player "
    "position, posture, movement, paddle position, scoreboard digits. "
    "Use [INFERRED] for anything that depends on the ball: a serve or "
    "toss, which stroke was played, a bounce, placement, spin, whether "
    "the ball was in or out, who won. If the ball is not visible, do not "
    "tag ball events as [SEEN]. "
    "3) Point outcome. If the clip contains a decided point and you can "
    "determine how it ended, state when and how, and what you saw that "
    "shows it. If you cannot determine it, write NOT DETERMINABLE. "
    "4) Coaching. For each player, name one thing to work on only if you "
    "can give the time range where the supporting movement is visible "
    "and the ball events it depends on are visible. Otherwise write NO "
    "COACHING SUPPORTED for that player. No coaching is an acceptable "
    "answer."
)


def templates_v2() -> dict[str, str]:
    return {"point_review_v2": POINT_REVIEW_V2}
