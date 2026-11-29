"""Tests for the HTML report prototype's labeling contract."""

from ppperf.report import render, MOCK_CAUSE


def _report():
    return {
        "video": "/tmp/x.mp4",
        "player_side": "left",
        "points_detected": 1,
        "points_lost_by_player": 1,
        "diagnoses": [{
            "index": 1, "clip_start": 14.4, "clip_end": 17.9,
            "winner_side": "right", "loser_side": "left",
            "observable": ["right won the point"],
            "review_prompts": ["generic checklist: tag what ended the point"],
            "confidence": "facts-only", "abstain_reason": None,
        }],
        "review_queue": [1],
        "scope_note": "Report-schema prototype.",
    }


def test_all_four_labels_present():
    out = render(_report(), "T", assistant_review="looked at it")
    assert ">ACTUAL</span>" in out
    assert ">TEMPLATE</span>" in out
    assert ">MOCKED</span>" in out
    assert ">ASSISTANT REVIEW</span>" in out
    assert ">UNVALIDATED</span>" in out
    assert MOCK_CAUSE in out  # mocked sections carry the fixed disclaimer


def test_template_separate_from_actual():
    # generic checklist must not sit inside the ACTUAL card
    out = render(_report(), "T")
    assert 'card template' in out
    assert "generic, not from this footage" in out


def test_no_internal_path_in_output():
    out = render(_report(), "PingPod replay - public sample")
    assert "/tmp/" not in out
    assert "PingPod replay - public sample" in out


def test_actual_facts_rendered():
    out = render(_report(), "T")
    assert "right won the point" in out
    assert "clip 14.4s - 17.9s" in out


def test_mocked_disclaimer_says_not_from_footage():
    assert "NOT derived from the footage" in MOCK_CAUSE


def test_one_sided_point_list_is_called_out():
    r = _report()
    assert "Incomplete point list" not in render(r, "T")
    r["one_sided_note"] = "Only the right score zone is watched."
    assert "Incomplete point list" in render(r, "T")
    assert "Only the right score zone is watched." in render(r, "T")
