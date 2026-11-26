"""Scoring-sheet renderer contract: blind, annotation-first, missing stays missing."""

from ppperf.evalharness import ModelOutput, blind_sheet
from ppperf.scoresheet import demo, render_sheet


def _rows():
    outs = [
        ModelOutput("p1", "pipeline", "run-a", ["claim one"], True, "do X"),
        ModelOutput("p1", "full-context", "run-b", ["claim two"], False, "do Y"),
    ]
    return blind_sheet(outs, seed=7)


def test_blind_identity_never_leaks():
    out = render_sheet(_rows(), "T", synthetic=True)
    assert "pipeline" not in out
    assert "full-context" not in out
    assert "run-a" not in out and "run-b" not in out


def test_annotation_phase_comes_first():
    out = render_sheet(_rows(), "T", synthetic=True)
    assert out.index("PHASE 1") < out.index("PHASE 2")
    assert out.index("reference footage") < out.index("rate the anonymized")
    # coach truth fields exist per point, before the blinded outputs
    assert 'name="truth_det_p1"' in out
    assert 'name="truth_p1"' in out


def test_clip_context_rendered_or_explicit_placeholder():
    rows = _rows()
    with_clip = render_sheet(rows, "T", synthetic=True, clips={"p1": "clips/p1.mp4"})
    assert 'src="clips/p1.mp4"' in with_clip
    without = render_sheet(rows, "T", synthetic=True)
    assert "reference clip not attached yet" in without


def test_no_prefilled_verdicts_and_missing_exports_null():
    out = render_sheet(_rows(), "T", synthetic=True)
    # nothing is checked by default: a blank sheet carries no verdicts
    # (the exporter's `:checked` selector in the script is fine)
    assert "checked>" not in out and 'checked "' not in out and " checked " not in out
    # the exporter emits null for untouched fields, never a default verdict
    assert "?.value ?? null" in out
    assert "'unsure'" not in out.split("const BLINDS")[1]  # no unsure default in export logic


def test_all_rater_fields_present_per_blind():
    rows = _rows()
    out = render_sheet(rows, "T", synthetic=True)
    for r in rows:
        b = r["blind_id"]
        assert f'name="det_{b}"' in out
        assert f'name="adv_{b}"' in out
        assert f'name="c_{b}_0"' in out


def test_export_and_synthetic_banner():
    out = render_sheet(_rows(), "T", synthetic=True)
    assert "exportRatings" in out
    assert "ratings.json" in out
    assert "SYNTHETIC DEMO DATA" in out
    real = render_sheet(_rows(), "T", synthetic=False)
    assert "SYNTHETIC DEMO DATA" not in real


def test_demo_renders():
    out = demo()
    assert "SYNTHETIC DEMO DATA" in out
    assert "cut identity sealed" in out
