from ppperf.matchlog import (
    analyze_game,
    analyze_match,
    assign_servers,
    is_complete,
)

# Hand-verified game, first server A, A wins 11-6.
# index: 0A 1A 2B 3B 4A 5A 6B 7B 8A 9A 10B 11A 12A 13A 14B 15A 16A
GAME = list("AABBAABBAABAAABAA")
# rotation (2-serve blocks, A first): A serves {0,1,4,5,8,9,12,13,16},
# B serves {2,3,6,7,10,11,14,15}

# Balanced game, first server A, A wins 11-6 with no dominant pattern.
# index: 0A 1A 2B 3A 4A 5A 6A 7B 8A 9B 10A 11B 12B 13B 14A 15A 16A
# (Corrected 2026-11-28: the earlier string ended ...AAAB, which reaches 11-5
# after 16 points and then records a 17th. That is not a possible game.)
BALANCED = list("AABAAAABABABBBAAA")


def test_game_complete():
    assert is_complete(GAME)
    assert is_complete(BALANCED)


def test_serve_rotation_first_block():
    servers = assign_servers(list("AAAAAAAAAAA"), "A")
    assert servers == ["A", "A", "B", "B", "A", "A", "B", "B", "A", "A", "B"]


def test_serve_rotation_deuce_alternates():
    # reach 10-10 after 20 points, then A wins two straight
    winners = list("AB" * 10) + ["A", "A"]
    servers = assign_servers(winners, "A")
    assert servers[18] == "B" and servers[19] == "B"
    assert servers[20] == "A" and servers[21] == "B"
    g = analyze_game(winners, "A")
    assert g.deuce and g.score == (12, 10) and g.winner == "A"


def test_serve_receive_splits():
    g = analyze_game(GAME, "A")
    a = g.sides["A"]
    assert a.serve_total == 9 and a.serve_won == 9  # A swept own serve
    assert a.serve_win_pct == 100.0
    b = g.sides["B"]
    assert b.serve_total == 8 and b.serve_won == 6  # B won 2,3,6,7,10,14 on own serve
    assert a.receive_won == 2 and a.receive_total == 8  # A won 11 and 15 on B's serve
    assert g.score == (11, 6) and g.winner == "A" and not g.deuce


def test_comeback_tracking():
    # B leads 0-6, A reels off 11 straight
    winners = list("BBBBBB" + "A" * 11)
    g = analyze_game(winners, "A")
    assert g.winner == "A" and g.comeback_from == 6
    assert g.sides["A"].longest_run == 11


def test_match_rollup():
    m = analyze_match([
        (GAME, "A"),
        (list("BBBBBBBBBBB"), "B"),  # B blanks A in game 2; B serves first
        (list("AAAAAAAAAAA"), "A"),
    ])
    assert m.game_score == (2, 1) and m.winner == "A"
    a = m.sides["A"]
    assert a.serve_total == 9 + 5 + 6  # game2 (B first): A serves 5
    assert a.serve_won == 9 + 0 + 6


def test_points_after_the_game_is_decided_are_rejected():
    import pytest
    from ppperf.matchlog import decided_at
    overlong = list("AABAAAABABABBAAAB")  # 11-5 after 16 points, then one more
    assert decided_at(overlong) == 16
    assert not is_complete(overlong)
    with pytest.raises(ValueError, match="after the game was decided"):
        analyze_game(overlong, "A")
    assert not is_complete(list("A" * 15 + "B" * 3))
    with pytest.raises(ValueError, match="incomplete"):
        analyze_game(list("AAAA"), "A")
    with pytest.raises(ValueError, match="unknown point winner"):
        decided_at(list("AAXA"))


def test_level_games_have_no_winner():
    m = analyze_match([(list("A" * 11), "A"), (list("B" * 11), "B")])
    assert m.game_score == (1, 1) and m.winner is None
    from ppperf.coach import why_winner_won
    assert why_winner_won(m)["winner"] is None
