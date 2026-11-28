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


def test_reads_carry_an_interval_and_say_when_they_are_weak():
    from ppperf.coach import SUPPORTED, WEAK
    # 26 serve points at 65% vs 25 receive points at 44%: the gap rule fires,
    # but the two 95% intervals overlap, so the read is marked weak.
    m = analyze_match([
        (list("AABBAABBAABAAABAA"), "A"),
        (list("AAAAAABBBBBBBBBBB"), "B"),
        (list("AABAAAABABABBAABA"), "A"),
    ])
    bal = [i for i in advice_for(m, "A") if i["area"] == "balance"]
    assert bal and bal[0]["strength"] == WEAK and "n=" in bal[0]["interval"]
    # 0 of 12 on serve is far outside chance: supported.
    m2 = analyze_match([(list("BBBBBBBBBBB"), "A"), (list("BBBBBBBBBBB"), "A")])
    serve = [i for i in advice_for(m2, "A") if i["area"] == "serve"][0]
    assert serve["strength"] == SUPPORTED
