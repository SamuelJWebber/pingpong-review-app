import json
from pathlib import Path

from ppperf.replay import parse_replay_page
from ppperf.spindex import (
    current_rating,
    parse_rating_history,
    parse_results,
    record_summary,
)

FIX = Path(__file__).parent / "fixtures"


def test_replay_page_parse():
    html = (FIX / "pingpod_replay_page.html").read_text(encoding="utf-8")
    ref = parse_replay_page(html)
    assert ref is not None
    assert ref.mp4_url == (
        "https://storage.googleapis.com/podify-pingpod-clips/clips/camera1/"
        "2024/7/29/6c63310f-46ef-4dc6-bc33-8ab2235308d7.mp4"
    )
    assert ref.camera == "camera1"
    assert ref.recorded_date == "2024-07-29"
    assert ref.clip_id == "6c63310f-46ef-4dc6-bc33-8ab2235308d7"
    assert ref.session_label == "Jul 29th at East 86th - Private Pod"


def test_replay_page_no_video():
    assert parse_replay_page("<html><body>nothing</body></html>") is None


def test_spindex_rating_history():
    rows = json.loads((FIX / "spindex_rating_history_PLAYER_A.json").read_text())
    hist = parse_rating_history(rows)
    assert len(hist) == 2
    latest = max(hist, key=lambda e: e.date)
    assert latest.new_rating == 2932
    assert current_rating(hist) == 2932


def test_spindex_results_from_player_perspective():
    rows = json.loads((FIX / "spindex_results_PLAYER_A.json").read_text())
    results = parse_results(rows, "PLAYER_A")
    assert len(results) == 1
    r = results[0]
    assert r.result == "Won"
    assert r.opponent == "Dimitrij Ovtcharov"
    assert r.opponent_spindex_id == "M10438"
    assert r.event_type == "1:1 Challenge"
    assert r.own_rating_after == 2932
    assert r.opponent_rating_before == 2903
    assert set(r.game_scores) == {"gm_1", "gm_2", "gm_3", "gm_4", "gm_5"}
    # UI displays these values verbatim; sign matches game outcome
    assert [r.game_scores[f"gm_{i}"] for i in range(1, 6)] == [-14, -10, 6, 6, 6]
    assert "partially verified" in r.scores_encoding
    s = record_summary(results)
    assert s["wins"] == 1 and s["losses"] == 0 and s["win_rate_pct"] == 100.0


def test_spindex_loser_perspective():
    rows = json.loads((FIX / "spindex_results_PLAYER_A.json").read_text())
    results = parse_results(rows, "M10438")
    assert results[0].result == "Lost"
    assert results[0].opponent == "Kanak Jha"


def test_spindex_empty_profile():
    hist = parse_rating_history(json.loads((FIX / "spindex_rating_history_PLAYER_B.json").read_text()))
    results = parse_results(json.loads((FIX / "spindex_results_PLAYER_B.json").read_text()), "PLAYER_B")
    assert hist == [] and results == []
    assert current_rating(hist) is None
    assert record_summary(results)["win_rate_pct"] is None


def test_spindex_snapshot_diff():
    old = {
        "current_rating": 600,
        "results": [],
        "rating_history": [],
    }
    new = {
        "current_rating": 645,
        "results": [
            {"date": "2026-11-30", "opponent_spindex_id": "M99999",
             "event_name": "1:1 Challenge | A vs B", "result": "Won"},
        ],
        "rating_history": [{"date": "2026-11-30", "old_rating": 600, "new_rating": 645,
                            "rating_change": 45, "event_name": "x"}],
    }
    from ppperf.spindex import diff_snapshots
    d = diff_snapshots(old, new)
    assert d["new_match_count"] == 1
    assert d["new_matches"][0]["opponent_spindex_id"] == "M99999"
    assert d["rating_delta"] == 45
    # identical snapshots -> no new matches
    assert diff_snapshots(new, new)["new_match_count"] == 0
