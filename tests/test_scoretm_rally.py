"""Tests for template-matching score reads on the fixture panel crops.

These need the withheld panel crops and skip on a clean checkout. The
pure point-pairing tests that used to live here moved to
tests/test_rally_logic.py on 2026-11-28: conftest skips by file, so they
were being skipped too although they need no fixture.
"""

import numpy as np
from PIL import Image

from ppperf.scoreboard import PINGPOD_SAMPLE_1080P as CAL
from ppperf.scoretm import build_templates, read_score_cells, split_cells, _white_mask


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
