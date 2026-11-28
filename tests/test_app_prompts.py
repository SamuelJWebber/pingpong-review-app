"""The prompts the app ships stay in step with the frozen ones.

Until 2026-11-28 nothing tied app/prompt.js to ppperf.evalprompts: the app
carried its own copy of neutral-v1 and a silent edit to either side would
have passed every test.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from ppperf.evalprompts import LEADING_TERMS, POINT_REVIEW, PROMPT_VERSION

ROOT = Path(__file__).resolve().parent.parent


def test_app_ships_the_frozen_neutral_v1_text():
    js = (ROOT / "app" / "prompt.js").read_text()
    m = re.search(r'window\.PP_PROMPT="((?:[^"\\]|\\.)*)"', js)
    assert m, "PP_PROMPT not found in app/prompt.js"
    assert json.loads('"' + m.group(1) + '"') == POINT_REVIEW
    assert f'window.PP_PROMPT_VERSION="{PROMPT_VERSION}"' in js


needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


def _frames_prompt() -> dict:
    code = ("const R=require('./app/review.js');console.log(JSON.stringify({v:R.PROMPT_VERSION,"
            "p:R.buildPrompt({images:4,frames:24,duration:6,spacing:0.26,"
            "profile:{side:'near',hand:'right',level:'beginner'}})}))")
    out = subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return json.loads(out)


@needs_node
def test_frames_prompt_keeps_the_neutral_rules():
    """frames-v1 is the prompt the app sends when it asks a model itself.

    It is a product prompt with a rubric, not the clean-evaluation prompt, so
    it is checked for the same failure modes rather than frozen as neutral-v1.
    This is a regression guard like the one in test_evalprompts.py. It does not
    show the prompt is unbiased, and nothing here shows a model answers it well.
    """
    d = _frames_prompt()
    low = d["p"].lower()
    assert d["v"] == "frames-v1"
    # no reference to an earlier answer or to prior context ("again" as a
    # word: the rubric says "jammed against the body", which is unrelated)
    for ref in ("previous", "earlier answer", "before,"):
        assert ref not in low, ref
    assert not re.search(r"\bagain\b", low)
    # saying "cannot tell" is spelled out for every part, as easy as committing
    for need in ('answer "uncertain"', "set determinable to false", "no observations is an acceptable answer",
                 "not_assessed", '"seen"', '"inferred"', "instead of guessing"):
        assert need in low, need
    # LEADING_TERMS came from the pilot's challenge wording ("is 'recover
    # faster' actually right?"). frames-v1 names all ten rubric items, and
    # recovery is one of them, so that one word is exempt as rubric vocabulary
    # and must appear exactly once. Every other term still applies.
    assert low.count("recover") == 1 and "- recovery: return to ready" in low
    for term in LEADING_TERMS:
        if term in ("recover", "recovery"):
            continue
        assert term not in low, term
    # the model is told what it cannot see, and to keep measurements out
    for need in ("usually not visible", "spin, speed or landing spot", "do not quote angles, speeds"):
        assert need in low, need
