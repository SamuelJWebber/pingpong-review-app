"""Tests for the point-diagnosis workflow (pure logic; video path manual)."""

from ppperf.rally import PointEvent
from ppperf.diagnose import diagnose_point, review_queue


def _ev(side="right", conf="paired"):
    return PointEvent(clip_start=14.4, score_change_at=17.9, side=side, confidence=conf)


def test_candidate_window_labeled_unverified():
    d = diagnose_point(_ev(), 1, score_after=(18, 13))
    joined = " ".join(d.observable)
    assert "UNVERIFIED" in joined
    assert "candidate window 14.4s-17.9s" in joined
    # no duration or rally-shape claim survives anywhere in the output
    assert "point activity" not in joined
    assert "extended rally" not in joined
    assert "quick point" not in joined
    assert "18-13" in joined
    assert d.confidence == "facts-only"


def test_score_flip_labeled_delayed_marker():
    d = diagnose_point(_ev(), 1, score_after=None)
    assert any("delayed outcome marker" in o for o in d.observable)


def test_review_prompt_is_generic_checklist_not_cause():
    d = diagnose_point(_ev(), 1, score_after=None)
    assert any("generic checklist" in h for h in d.review_prompts)
    # every diagnosis carries the technique abstention line
    assert any("abstaining on technique" in h for h in d.review_prompts)


def test_no_shape_derived_drill():
    d = diagnose_point(_ev(), 1, score_after=None)
    assert not hasattr(d, "drill")
    for prompt in d.review_prompts:
        assert "drill" not in prompt


def test_abstains_without_motion():
    d = diagnose_point(_ev(conf="score-only"), 1, score_after=None)
    assert d.confidence == "abstained"
    assert d.abstain_reason


def test_loser_side():
    d = diagnose_point(_ev(side="right"), 1, score_after=None)
    assert d.loser_side == "left"


def test_review_queue():
    ds = [diagnose_point(_ev(), i + 1, score_after=None) for i in range(3)]
    assert review_queue(ds) == [1, 2, 3]
    assert review_queue([]) == []
