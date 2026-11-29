"""Real model-run fixtures: validation, labels, rendering."""

import json

import pytest

from ppperf.modelruns import FixtureError, load_run, overall_label, validate_run
from ppperf.playerux import render_run_review


def _run(**over):
    run = {
        "id": "run-2026-11-26-may30-p1",
        "captured_at": "2026-11-26T05:01:00Z",
        "model_surface": "gemini.google.com web chat, 'Neon' picker, Personal Intelligence OFF",
        "chat_url": "https://gemini.google.com/app/44b4b84d278e778d",
        "prompt_id": "POINT_REVIEW neutral-v1",
        "clip": {
            "source_video": "user-photos-2026-05-30-2220.mp4",
            "provenance_class": "pingpod_replay_saved_to_photos",
            "start_s": 17.5,
            "end_s": 23.5,
        },
        "response_text": "The clip shows a table tennis point ...",
        "verification": {
            "checks": [
                {"claim": "scoreboard flip at clip start marks previous point",
                 "state": "CONFIRMED-CORRECT",
                 "checked_against": "local frames 17.50-18.00"},
                {"claim": "point won by far player",
                 "state": "NOT-VERIFIED",
                 "checked_against": "no in-clip scoreboard update for this point"},
            ]
        },
    }
    run.update(over)
    return run


def test_valid_run_passes():
    assert validate_run(_run())["id"] == "run-2026-11-26-may30-p1"


def test_missing_provenance_is_hard_error():
    run = _run()
    del run["clip"]["provenance_class"]
    with pytest.raises(FixtureError):
        validate_run(run)


def test_unknown_provenance_class_rejected():
    with pytest.raises(FixtureError):
        validate_run(_run(clip={"source_video": "x.mp4", "provenance_class": "found_online",
                                "start_s": 0, "end_s": 6}))


def test_empty_response_rejected():
    with pytest.raises(FixtureError):
        validate_run(_run(response_text="  "))


def test_bad_verification_state_rejected():
    run = _run()
    run["verification"]["checks"][0]["state"] = "PROBABLY-RIGHT"
    with pytest.raises(FixtureError):
        validate_run(run)


def test_load_run_roundtrip(tmp_path):
    p = tmp_path / "r.json"
    p.write_text(json.dumps(_run()))
    assert load_run(p)["chat_url"].endswith("44b4b84d278e778d")


def test_overall_label_never_claims_accuracy():
    label = overall_label(_run())
    assert "UNVERIFIED" in label
    assert "no accuracy claim" in label
    assert "1/2" in label


def test_render_marks_output_unverified_with_provenance():
    out = render_run_review([_run()])
    assert "UNVERIFIED" in out
    assert "not coach truth" in out
    assert "user-photos-2026-05-30-2220.mp4" in out
    assert "pingpod_replay_saved_to_photos" in out
    assert "44b4b84d278e778d" in out
    # response text is data, never interpolated as HTML
    assert "The clip shows a table tennis point" in out


def test_render_escapes_verbatim_text():
    out = render_run_review([_run(response_text="x <script>alert(1)</script> y")])
    assert "<script>alert(1)</script>" not in out


def test_render_never_shows_internal_paths():
    out = render_run_review([_run()])
    assert "/home/" not in out and "/downloads" not in out


def test_review_has_beside_layout_clickable_markers_and_clear_derived_label():
    run = _run()
    run["clip"]["local_file"] = "c.mp4"
    run["markers"] = [{"label": "serve ~1.5s", "t": 1.5}]
    run["analyst_summary"] = {"near": {"top_correction": "a", "evidence": "b", "practice_priority": "c"},
                              "far": None, "abstention_reason": "model abstained"}
    out = render_run_review([run], clip_dir="/clips")
    assert "class=\"duo\"" in out
    assert "v.currentTime = m.t" in out
    assert "MODEL-DERIVED" in out and "not the model's words" in out
    assert "/clips/c.mp4" in out
    assert "serve ~1.5s" in out
    # per-player: summary is keyed by side and far side abstains explicitly
    assert "r.summ[side]" in out
    assert "ABSTENTION" in out
    assert "model abstained" in out
    assert "r.summ.abstention_reason" in out


def test_label_names_a_claim_that_was_checked_and_found_wrong():
    run = _run()
    run["verification"]["checks"][0]["state"] = "CONFIRMED-WRONG"
    label = overall_label(run)
    assert "0/2" in label and "1 checked claim CONFIRMED WRONG" in label and "UNVERIFIED" in label
    assert "CONFIRMED WRONG" not in overall_label(_run())


def test_fixture_text_reaches_the_page_only_through_the_escaper():
    # Claims and analyst summaries are built from model output. The page
    # script must not concatenate them into innerHTML unescaped.
    run = _run()
    run["analyst_summary"] = {"near": {"top_correction": "a", "evidence": "b", "practice_priority": "c"},
                              "far": None, "abstention_reason": "r"}
    out = render_run_review([run])
    for raw in ("' + c.claim + '", "' + c.checked_against + '", "' + pp.top_correction",
                "' + pp.evidence + '", "' + pp.practice_priority;"):
        assert raw not in out, raw
    for safe in ("esc(c.claim)", "esc(c.checked_against)", "esc(pp.top_correction)",
                 "esc(pp.evidence)", "esc(pp.practice_priority)", "esc(r.summ.abstention_reason"):
        assert safe in out, safe
