from ppperf.coach import advice_for, why_winner_won
from ppperf.matchlog import analyze_match

from .test_matchlog import BALANCED, GAME


def _areas(items):
    return {i["area"] for i in items}


def test_serve_leak_flagged():
    # A loses every point twice; A serves 12 of 22 points across two games
    m = analyze_match([
        (list("BBBBBBBBBBB"), "A"),
        (list("BBBBBBBBBBB"), "A"),
    ])
    areas = _areas(advice_for(m, "A"))
    assert "serve" in areas
    for item in advice_for(m, "A"):
        assert "framing" in item and "score-pattern" in item["framing"]


def test_endgame_flagged():
    deuce_loss = list("AB" * 10) + ["B", "B"]  # 10-12
    m = analyze_match([(deuce_loss, "A"), (deuce_loss, "B")])
    areas = _areas(advice_for(m, "A"))
    assert "endgame" in areas


def test_blown_lead_flagged():
    # A up 6-0 then loses the game
    winners = list("AAAAAA" + "B" * 11)
    m = analyze_match([(winners, "A")])
    items = advice_for(m, "A")
    assert "leads" in _areas(items)
    assert any("6 down" in i["evidence"] for i in items if i["area"] == "leads")


def test_no_dominant_pattern_summary():
    m = analyze_match([(BALANCED, "A")])
    items = advice_for(m, "A")
    assert _areas(items) == {"summary"}


def test_why_winner_won_deciding_factor():
    m = analyze_match([(GAME, "A")])
    w = why_winner_won(m)
    assert w["winner"] == "A"
    assert any("serve points" in f for f in w["deciding_factors"])
    assert "score-level only" in w["framing"]
