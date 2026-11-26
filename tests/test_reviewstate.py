import json
import pytest
from ppperf.modelruns import FixtureError, load_runs
from ppperf.reviewstate import (WorkflowError, import_response, render_workflow,
                                validate_workflow, view_state)

RUNS = load_runs("ppperf/fixtures_modelruns")
MAY = RUNS[0]["clip"]


def clips():
    return [
        {"id": "may30-p1", "local_file": "point-2026-05-30-game2-p1.mp4",
         "source_video": MAY["source_video"], "start_s": MAY["start_s"], "end_s": MAY["end_s"], "label": "May 30 pt"},
        {"id": "oct20-p5", "local_file": "p5.mp4", "source_video": "user-photos-2026-10-20-24min.mp4",
         "start_s": 1392, "end_s": 1399.5, "label": "Oct 20 p5"},
    ]


def attempts():
    return [
        {"clip_id": "may30-p1", "state": "completed", "run_id": RUNS[0]["id"]},
        {"clip_id": "oct20-p5", "state": "failed", "error": "Gemini replied with a generic error; no review text."},
    ]


def test_failed_clip_never_shows_other_clips_run():
    v = view_state(clips()[1], attempts(), RUNS)
    assert v["state"] == "failed" and v["run"] is None and v["error"]


def test_completed_clip_shows_its_own_run():
    assert view_state(clips()[0], attempts(), RUNS)["run"]["id"] == RUNS[0]["id"]


def test_latest_attempt_wins_failed_after_completed_hides_old_result():
    a = attempts() + [{"clip_id": "may30-p1", "state": "analyzing"}]
    v = view_state(clips()[0], a, RUNS)
    assert v["state"] == "analyzing" and v["run"] is None


def test_completed_bound_to_wrong_clip_is_hard_error():
    a = [{"clip_id": "oct20-p5", "state": "completed", "run_id": RUNS[0]["id"]}]
    with pytest.raises(WorkflowError):
        validate_workflow(clips(), a, RUNS)


def test_failed_needs_error_and_noncompleted_cannot_carry_run():
    with pytest.raises(WorkflowError):
        validate_workflow(clips(), [{"clip_id": "oct20-p5", "state": "failed"}], RUNS)
    with pytest.raises(WorkflowError):
        validate_workflow(clips(), [{"clip_id": "oct20-p5", "state": "analyzing", "run_id": RUNS[0]["id"]}], RUNS)


def test_unknown_state_and_clip_rejected():
    with pytest.raises(WorkflowError):
        validate_workflow(clips(), [{"clip_id": "oct20-p5", "state": "done"}], RUNS)
    with pytest.raises(WorkflowError):
        validate_workflow(clips(), [{"clip_id": "nope", "state": "queued"}], RUNS)


def test_import_rejects_provider_error_and_short_text():
    c = clips()[1]
    kw = dict(chat_url="u", captured_at="t", model_surface="m", prompt_id="p",
              provenance_class="pingpod_replay_saved_to_photos", run_id="r")
    with pytest.raises(FixtureError):
        import_response(c, "I seem to be encountering an error. Can I try something else for you? " * 3, **kw)
    with pytest.raises(FixtureError):
        import_response(c, "short", **kw)


def test_import_ok_starts_fully_unverified_and_binds_to_clip():
    c = clips()[1]
    run = import_response(c, "Real looking review text. " * 10, chat_url="u", captured_at="t",
                          model_surface="m", prompt_id="p",
                          provenance_class="pingpod_replay_saved_to_photos", run_id="run-x")
    assert run["verification"]["checks"] == []
    a = [{"clip_id": "oct20-p5", "state": "completed", "run_id": "run-x"}]
    validate_workflow(clips(), a, RUNS + [run])


def test_render_hides_failed_text_and_escapes():
    out = render_workflow(clips(), attempts(), RUNS, clip_dir="/c")
    assert "No review exists for this clip" in out
    assert "</script><script>" not in out
    # the failed clip's payload carries no response text
    data = json.loads(out.split("const CLIPS = ")[1].split(";\nlet cur")[0].replace("<\\/", "</"))
    f = [d for d in data if d["id"] == "oct20-p5"][0]
    assert f["resp"] is None and f["state"] == "failed"


def test_import_marks_pasted_unverified_and_page_shows_it():
    c = clips()[1]
    run = import_response(c, "Real looking review text. " * 10, chat_url="u", captured_at="t",
                          model_surface="m", prompt_id="p",
                          provenance_class="pingpod_replay_saved_to_photos", run_id="run-x")
    assert "USER-PASTED, UNVERIFIED" in run["source"] and "input hygiene" in run["source"]
    a = [{"clip_id": "oct20-p5", "state": "completed", "run_id": "run-x"}]
    out = render_workflow(clips(), a, RUNS + [run], back_href="review.html")
    assert "USER-PASTED, UNVERIFIED" in out and 'href="review.html"' in out


def test_entry_page_links_to_workflow():
    from ppperf.playerux import render_run_review
    assert 'href="workflow.html"' in render_run_review(RUNS, workflow_href="workflow.html")
