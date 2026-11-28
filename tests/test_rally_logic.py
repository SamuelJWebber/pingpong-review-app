"""Point-event pairing and motion logic: pure functions plus generated video.

No withheld fixture is needed here. The pure tests moved out of
tests/test_scoretm_rally.py (2026-11-28), where a file-level skip for the
panel-crop fixtures was hiding them. The video tests build short SYNTHETIC
test-pattern clips with ffmpeg (no table tennis, no people) and skip when
ffmpeg is not installed.
"""

import shutil
import subprocess

import numpy as np
import pytest

from ppperf.rally import (SIDES_MONITORED, analyze, find_motion_bursts, find_score_changes,
                          pair_points, scaled_size)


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


def test_scaled_size_keeps_the_aspect_ratio():
    assert scaled_size(1920, 1080) == (960, 540)
    assert scaled_size(1280, 720) == (960, 540)    # was squashed to 960x360
    assert scaled_size(1440, 1080) == (960, 720)   # 4:3
    assert scaled_size(1080, 1920) == (960, 1706)  # portrait phone clip, even height
    with pytest.raises(ValueError):
        scaled_size(0, 1080)


needs_ffmpeg = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None, reason="ffmpeg not installed")


def _synthetic(tmp_path, size, name):
    out = tmp_path / name
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",
                    f"testsrc=duration=2:size={size}:rate=10", "-pix_fmt", "yuv420p", str(out)], check=True)
    return out


@needs_ffmpeg
@pytest.mark.parametrize("size", ["1920x1080", "1280x720", "1080x1920", "1440x1080"])
def test_analyze_runs_on_any_frame_size(tmp_path, size):
    # Before 2026-11-28 anything not 1080 pixels high raised IndexError.
    r = analyze(_synthetic(tmp_path, size, "v.mp4"))
    assert r["duration_s"] == 2.0
    assert r["sides_monitored"] == list(SIDES_MONITORED) == ["right"]
    assert isinstance(r["point_events"], list)


@needs_ffmpeg
def test_observe_times_match_the_frame_they_describe(tmp_path):
    from ppperf.observe import features_series
    feats = features_series(_synthetic(tmp_path, "1280x720", "v.mp4"))
    # 20 frames at 10 fps -> 19 frame-to-frame diffs, the first at t=0.1 s
    assert len(feats) == 19
    assert feats[0].t == 0.1 and feats[-1].t == 1.9


def test_match_report_does_not_count_lost_points_from_a_one_sided_timeline(monkeypatch):
    from pathlib import Path
    from ppperf import diagnose
    fake = {"point_events": [{"clip_start": 1.0, "score_change_at": 3.0, "side": "right", "confidence": "paired"}],
            "sides_monitored": ["right"]}
    monkeypatch.setattr(diagnose, "analyze_video", lambda video: fake)
    r = diagnose.match_report(Path("x.mp4"), "left")
    assert r["points_detected"] == 1
    assert r["points_lost_by_player"] is None
    assert "not detected" in r["one_sided_note"]
    fake["sides_monitored"] = ["left", "right"]
    r2 = diagnose.match_report(Path("x.mp4"), "left")
    assert r2["points_lost_by_player"] == 1 and r2["one_sided_note"] is None
