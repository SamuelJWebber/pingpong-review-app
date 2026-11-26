"""Tests for the evaluation harness (synthetic fixtures only)."""

import pytest

from ppperf.evalharness import (
    AdviceVerdict,
    ClaimVerdict,
    CoachLabel,
    ModelOutput,
    abstention_contingency,
    advice_appropriateness,
    blind_sheet,
    factual_accuracy,
    reconcile,
    wilson_interval,
)


def _labels(point="p1", agree=True):
    a = CoachLabel(point, "coach-a", True, "net error", "recover stance", "quick")
    b = CoachLabel(point, "coach-b", True, "net error", "recover stance", "quick")
    if not agree:
        b = CoachLabel(point, "coach-b", False, "unclear", "footwork", "quick")
    return [a, b]


def test_reconcile_agreement():
    t = reconcile(_labels())
    assert t.coach_agreement and t.determinable and t.point_class == "quick"


def test_reconcile_disagreement_is_own_class():
    t = reconcile(_labels(agree=False))
    assert not t.coach_agreement
    # disagreed determinability resolves to the conservative value
    assert t.determinable is False


def test_reconcile_rejects_mixed_points():
    with pytest.raises(AssertionError):
        reconcile(_labels("p1") + _labels("p2"))


def test_wilson_interval_bounds_and_small_n_honesty():
    lo, hi = wilson_interval(18, 20)
    assert 0.68 < lo < 0.9 < hi < 1.0
    lo2, hi2 = wilson_interval(1, 2)
    assert hi2 - lo2 > 0.4  # tiny samples produce wide intervals
    assert wilson_interval(0, 0) == (0.0, 1.0)


def test_factual_accuracy_per_cut():
    outs = [
        ModelOutput("p1", "pipeline", "r1", ["c1", "c2"], True, "a"),
        ModelOutput("p1", "full-context", "r2", ["c1", "c2"], True, "a"),
    ]
    verdicts = [
        ClaimVerdict("r1", "c1", True), ClaimVerdict("r1", "c2", False),
        ClaimVerdict("r2", "c1", True), ClaimVerdict("r2", "c2", True),
    ]
    acc = factual_accuracy(verdicts, outs)
    assert acc["pipeline"]["rate"] == 0.5
    assert acc["full-context"]["confirmed"] == 2
    assert acc["pipeline"]["wilson95"][0] < 0.5 < acc["pipeline"]["wilson95"][1]


def test_abstention_both_error_directions():
    truths = [reconcile(_labels("p1")), reconcile(_labels("p2", agree=True))]
    outs = [
        ModelOutput("p1", "full-context", "r1", [], False, "a"),  # hedged, truth determinable
        ModelOutput("p2", "full-context", "r2", [], True, "a"),   # committed, determinable
    ]
    table = abstention_contingency(outs, truths)
    assert table["useless_hedging"] == 1
    assert table["correct_commit"] == 1
    assert table["hallucinated_certainty"] == 0


def test_abstention_skips_coach_disagreement():
    truths = [reconcile(_labels("p1", agree=False))]
    outs = [ModelOutput("p1", "full-context", "r1", [], True, "a")]
    table = abstention_contingency(outs, truths)
    assert sum(table.values()) == 0  # excluded, not silently resolved


def test_advice_appropriateness_per_class_and_cut():
    truths = [reconcile(_labels("p1")), reconcile(_labels("p2"))]
    outs = [
        ModelOutput("p1", "pipeline", "r1", [], True, "a"),
        ModelOutput("p2", "full-context", "r2", [], True, "a"),
    ]
    verdicts = [AdviceVerdict("r1", "wrong"), AdviceVerdict("r2", "defensible")]
    res = advice_appropriateness(verdicts, outs, truths)
    assert res["quick|pipeline"]["ok"] == 0
    assert res["quick|full-context"]["share"] == 1.0


def test_blind_sheet_hides_cut_identity():
    outs = [ModelOutput("p1", "pipeline", "r1", ["x"], True, "a")]
    rows = blind_sheet(outs, seed=42)
    assert rows[0]["blind_id"]
    assert "pipeline" not in rows[0]["text"] and "pipeline" not in rows[0]["blind_id"]
    # deterministic for the same seed
    assert blind_sheet(outs, seed=42)[0]["blind_id"] == rows[0]["blind_id"]
