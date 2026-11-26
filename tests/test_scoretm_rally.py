"""Tests for template-matching score reads and point-event pairing.

Video-dependent analysis is validated manually (docs/video-first-mvp.md);
these tests cover the pure logic and the fixture panel crops.
"""

import numpy as np
from PIL import Image

from ppperf.scoreboard import PINGPOD_SAMPLE_1080P as CAL
from ppperf.scoretm import build_templates, read_score_cells, split_cells, _white_mask
from ppperf.rally import find_motion_bursts, find_score_changes, pair_points


def _templates():
    t5 = Image.open("tests/fixtures/scoreboard_panel_t5.png")  # 18-12
    t22 = Image.open("tests/fixtures/scoreboard_panel_t22.png")  # 18-13
    return build_templates([
        (t5, CAL.big_left, "18"), (t5, CAL.big_right, "12"),
        (t22, CAL.big_right, "13"),
    ])


def test_template_read_t5():
    r = read_score_cells(Image.open("tests/fixtures/scoreboard_panel_t5.png"), CAL, _templates())
    assert r["left"]["score"] == 18
    assert r["right"]["score"] == 12


def test_template_read_t22_discriminates_2_vs_3():
    r = read_score_cells(Image.open("tests/fixtures/scoreboard_panel_t22.png"), CAL, _templates())
    assert r["left"]["score"] == 18
    assert r["right"]["score"] == 13  # the case tesseract could not do


def test_split_cells_two_digits():
    t5 = Image.open("tests/fixtures/scoreboard_panel_t5.png")
    x, y, w, h = CAL.big_left
    mask = _white_mask(t5.crop((x, y, x + w, y + h)).resize((w * 2, h * 2), Image.LANCZOS))
    assert len(split_cells(mask)) == 2


def test_find_motion_bursts():
    s = np.array([1.0] * 50 + [5.0] * 8 + [1.0] * 42)
    bursts = find_motion_bursts(s, fps=10, thr_mult=1.0)
    assert len(bursts) == 1
    assert abs(bursts[0].start - 5.0) < 0.2
    assert abs(bursts[0].end - 5.8) < 0.2


def test_find_score_changes():
    a = np.zeros((20, 10, 10))
    a[15:] = 255  # changes at frame 15 of 10fps -> t=1.5s
    assert find_score_changes(a, fps=10) == [1.5]
    assert find_score_changes(np.zeros((20, 10, 10)), fps=10) == []


def test_pair_points_uses_motion_for_clip_start():
    bursts = find_motion_bursts(np.array([1.0] * 50 + [5.0] * 8 + [1.0] * 100), fps=10, thr_mult=1.0)
    events = pair_points([8.0], bursts, side="right")
    assert events[0].clip_start == bursts[0].start
    assert events[0].score_change_at == 8.0
    assert events[0].confidence == "paired"


def test_pair_points_score_only_when_no_burst():
    events = pair_points([8.0], [], side="right")
    assert events[0].confidence == "score-only"
