"""Player-flow demo contract: synthetic, labeled, no real data."""

from ppperf.playerux import render_demo


def test_synthetic_banner_and_mock_labels():
    out = render_demo()
    assert "SYNTHETIC FLOW DEMO" in out
    assert out.count('tag m') >= 4  # upload, clip, feedback, plan all mocked
    assert "MOCKED practice plan" in out


def test_flow_steps_present():
    out = render_demo()
    for step in ("upload", "who are you", "your points", "practice plan"):
        assert step in out


def test_no_internal_paths_or_real_data():
    out = render_demo()
    assert "/home/" not in out and "/downloads" not in out
    assert "pingpod.com/replays" not in out
    # scoreboard data is invented fixture text, not the sample's real scores
    assert "18-12" not in out


def test_side_picker_and_point_nav_logic_present():
    out = render_demo()
    assert "function pick" in out and "function sel" in out
    assert "near player (left)" in out and "far player (right)" in out
