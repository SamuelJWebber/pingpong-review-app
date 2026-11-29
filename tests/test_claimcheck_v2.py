"""neutral-v2 prompt and structure check.

The two response strings below are SYNTHETIC TEST DATA written for this
test. They are not model output and not coaching. The first imitates the
FORM of the unsupported-serve failure seen in the private p3 audit
(a serve and toss stated at a specific early time with no visible basis,
untagged lines, coaching with no time range). The private response itself
is not in this repo.

LIMIT: passing or failing here shows only that a response's structure
follows or breaks the v2 format. It says nothing about whether a model
can see the ball or whether any claim is true.
"""
from ppperf.claimcheck import check_response
from ppperf.evalprompts import (LEADING_TERMS, POINT_REVIEW, PROMPT_VERSION,
                                PROMPT_VERSION_V2, POINT_REVIEW_V2,
                                templates, templates_v2)

SYNTHETIC_UNSUPPORTED = """\
0:00.0 - 0:00.5: The near player sets up sideways to serve.
0:00.6 - 0:01.0: The near player tosses the ball and serves at 0:01.0.
0:01.7 - 0:02.2: The far player returns the serve with a backhand push.
Coaching: the near player should take smaller steps.
"""

SYNTHETIC_COMPLIANT = """\
1) Clip boundaries: start UNCERTAIN (both players already in position). End: between points.
2) Moment by moment
0.0-1.0 s [SEEN] Near player stands close to the table, arm extended.
1.0-2.0 s [INFERRED] A ball exchange may be under way; the ball is not visible.
3) Point outcome: NOT DETERMINABLE.
4) Coaching
Near player: NO COACHING SUPPORTED.
Far player: NO COACHING SUPPORTED.
"""


def test_unsupported_form_is_flagged():
    flags = check_response(SYNTHETIC_UNSUPPORTED)
    text = " | ".join(flags)
    assert "missing clip-boundary answer" in text
    assert "moment line without tag" in text
    assert "coaching without time range" in text


def test_tagged_seen_ball_event_is_flagged():
    flags = check_response("1) boundaries UNCERTAIN\n2)\n0.5-1.0 s [SEEN] The near player serves.\n"
                           "3) NOT DETERMINABLE\n4) coaching: NO COACHING SUPPORTED\n")
    assert any("ball-dependent event tagged SEEN (serves)" in f for f in flags)


def test_compliant_form_has_no_flags():
    assert check_response(SYNTHETIC_COMPLIANT) == []


def test_v1_preserved_and_v2_is_separate():
    assert PROMPT_VERSION == "neutral-v1" and PROMPT_VERSION_V2 == "neutral-v2"
    assert "UNCERTAIN" not in POINT_REVIEW and "UNCERTAIN" in POINT_REVIEW_V2
    assert set(templates()) == {"point_review", "segmentation_check"}


def test_v2_has_required_instructions_and_no_leading_terms():
    low = POINT_REVIEW_V2.lower()
    for need in ("uncertain", "[seen]", "[inferred]", "not determinable",
                 "no coaching supported", "cannot determine"):
        assert need in low, need
    for name, text in templates_v2().items():
        for term in LEADING_TERMS:
            assert term not in text.lower(), (name, term)
        for ref in ("previous", "earlier answer", "before,", "again"):
            assert ref not in text.lower(), (name, ref)


def test_timestamp_line_starting_with_4_dot_is_not_a_coaching_header():
    # Regression (synthetic): a moment line such as "4.2-5.5s [INFERRED]: ..."
    # was parsed as the "4." coaching section header and flagged. The checker is
    # a format guard only; it says nothing about whether any claim is true.
    text = (
        "1) Clip boundaries\nStart: boundary unclear.\nEnd: boundary unclear.\n\n"
        "2) Moment by moment\n"
        "4.2-5.5s [INFERRED]: Synthetic test line, players stand still.\n\n"
        "3) Point outcome\nNOT DETERMINABLE.\n\n"
        "4) Coaching\nNear player: NO COACHING SUPPORTED.\nFar player: NO COACHING SUPPORTED.\n"
    )
    assert check_response(text) == []


def _seen(line: str) -> list[str]:
    return check_response("1) boundaries UNCERTAIN\n2)\n0.5-1.0 s [SEEN] " + line + "\n"
                          "3) NOT DETERMINABLE\n4) coaching: NO COACHING SUPPORTED\n")


def test_stroke_names_and_outcomes_tagged_seen_are_flagged():
    # Synthetic lines. Before 2026-11-28 none of these was flagged.
    for line, word in (("The far player hits a forehand smash that wins the rally.", "smash"),
                       ("The near player misses the ball long.", "misses"),
                       ("A backhand goes into the net.", "backhand"),
                       ("The rally continues.", "rally")):
        flags = _seen(line)
        assert any("ball-dependent event tagged SEEN" in f for f in flags), line
        assert any(word in f for f in flags), (line, flags)


def test_body_movement_that_reuses_a_ball_word_is_not_flagged():
    # Synthetic lines. Before 2026-11-28 "lands" and "pushes" were flagged here.
    for line in ("The near player returns to a ready stance and lands on his left foot.",
                 "The near player pushes off his back foot.",
                 "The far player steps left and blocks the view of the table end."):
        assert _seen(line) == [], line
