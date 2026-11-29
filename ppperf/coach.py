"""Rule-based coaching read from match score analytics.

Produces pattern-level observations with the evidence numbers attached.
Framing contract: these are score-pattern reads, not technique diagnosis.
Why a point was physically won or lost (serve quality, placement, footwork)
needs video/charting evidence on top: PongLens analysis of a PingPod
replay, or manual DataTT charting. Every item carries its numbers so the user
or a coach can judge the pattern directly.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from typing import Any, Sequence

from .matchlog import MatchStats, analyze_match

FRAMING = (
    "score-pattern read only; technique causes need video or charting evidence"
)

WEAK = "weak: the 95% interval is too wide to tell this apart from chance"
SUPPORTED = "supported: the 95% interval excludes the comparison value"


def wilson_interval(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson score interval (same formula as ppperf.evalharness)."""
    if n == 0:
        return (0.0, 1.0)
    p = k / n
    denom = 1 + z * z / n
    center = (p + z * z / (2 * n)) / denom
    margin = (z / denom) * ((p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5)
    return (max(0.0, center - margin), min(1.0, center + margin))


def _pct_interval(k: int, n: int) -> str:
    lo, hi = wilson_interval(k, n)
    return f"95% interval {round(100 * lo)}-{round(100 * hi)}%, n={n}"


def advice_for(m: MatchStats, player: str = "A") -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    me, opp = m.sides[player], m.sides["B" if player == "A" else "A"]

    if me.serve_win_pct is not None and me.receive_win_pct is not None:
        s_lo, s_hi = wilson_interval(me.serve_won, me.serve_total)
        r_lo, r_hi = wilson_interval(me.receive_won, me.receive_total)
        if me.serve_win_pct < 50 and me.serve_total >= 8:
            out.append({
                "area": "serve",
                "evidence": f"won {me.serve_won}/{me.serve_total} points on own serve ({me.serve_win_pct}%)",
                "interval": _pct_interval(me.serve_won, me.serve_total),
                "strength": SUPPORTED if s_hi < 0.5 else WEAK,
                "suggestion": "Own-serve points should be your stronger half. Review serve plus first attack; check whether serves are setting up the third ball or giving easy returns.",
                "framing": FRAMING,
            })
        if me.receive_win_pct is not None and me.receive_win_pct < 40 and me.receive_total >= 8:
            out.append({
                "area": "receive",
                "evidence": f"won {me.receive_won}/{me.receive_total} receive points ({me.receive_win_pct}%)",
                "interval": _pct_interval(me.receive_won, me.receive_total),
                "strength": SUPPORTED if r_hi < 0.4 else WEAK,
                "suggestion": "Return games are the leak. Practice receiving against the serves you faced; watch replay clips of lost receive points before the next session.",
                "framing": FRAMING,
            })
        gap = me.serve_win_pct - me.receive_win_pct
        if abs(gap) >= 20:
            weaker = "serve" if gap < 0 else "receive"
            out.append({
                "area": "balance",
                "evidence": f"serve {me.serve_win_pct}% vs receive {me.receive_win_pct}% ({gap:+.1f} gap)",
                "interval": f"serve {_pct_interval(me.serve_won, me.serve_total)}; "
                            f"receive {_pct_interval(me.receive_won, me.receive_total)}",
                # the two halves differ only if their intervals do not overlap
                "strength": SUPPORTED if (s_lo > r_hi or r_lo > s_hi) else WEAK,
                "suggestion": f"Big split between the two halves of your game; the {weaker} side decides your matches right now.",
                "framing": FRAMING,
            })

    deuce_games = [g for g in m.games if g.deuce]
    if deuce_games:
        lost = sum(1 for g in deuce_games if g.winner != player)
        if lost > len(deuce_games) / 2:
            out.append({
                "area": "endgame",
                "evidence": f"lost {lost}/{len(deuce_games)} deuce games",
                "suggestion": "Close games are slipping. Rehearse 9-9 and 10-10 situations: planned serve patterns and a clear first-attack choice.",
                "framing": FRAMING,
            })

    blown = [g for g in m.games if g.winner != player and g.comeback_from >= 4]
    if blown:
        worst = max(g.comeback_from for g in blown)
        out.append({
            "area": "leads",
            "evidence": f"opponent came back from {worst} down to take a game",
            "suggestion": "Leads are not being closed out. Use the timeout when momentum flips and reset to highest-percentage patterns at 8+ points.",
            "framing": FRAMING,
        })

    if opp.longest_run >= 5:
        out.append({
            "area": "runs",
            "evidence": f"opponent's longest scoring run: {opp.longest_run} straight points",
            "suggestion": "Long runs against you decide games. Break runs early: change serve, slow the pace, or take the timeout.",
            "framing": FRAMING,
        })

    if not out:
        out.append({
            "area": "summary",
            "evidence": f"games {m.game_score[0]}-{m.game_score[1]}, serve {me.serve_win_pct}%, receive {me.receive_win_pct}%",
            "suggestion": "No single pattern dominates this scoreline; tag points in the video for technique-level causes.",
            "framing": FRAMING,
        })
    return out


def why_winner_won(m: MatchStats) -> dict[str, Any]:
    """Score-level read of what decided the match, for the winner."""
    if m.winner is None:
        return {
            "winner": None,
            "game_score": m.game_score,
            "deciding_factors": ["match not decided: the games are level"],
            "framing": "score-level only; does not capture technique, tactics or luck on net/edge balls",
        }
    w = m.sides[m.winner]
    l = m.sides["B" if m.winner == "A" else "A"]
    factors = []
    if w.serve_win_pct is not None and l.serve_win_pct is not None:
        if w.serve_win_pct - l.serve_win_pct >= 10:
            factors.append(f"serve points {w.serve_win_pct}% vs {l.serve_win_pct}%")
    if w.receive_win_pct is not None and l.receive_win_pct is not None:
        if w.receive_win_pct - l.receive_win_pct >= 10:
            factors.append(f"receive points {w.receive_win_pct}% vs {l.receive_win_pct}%")
    if w.longest_run >= l.longest_run + 3:
        factors.append(f"longest run {w.longest_run} vs {l.longest_run}")
    return {
        "winner": m.winner,
        "game_score": m.game_score,
        "deciding_factors": factors or ["no single score-level factor separated the players"],
        "framing": "score-level only; does not capture technique, tactics or luck on net/edge balls",
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--games", required=True, help="see ppperf.matchlog --games")
    parser.add_argument("--player", default="A", choices=["A", "B"])
    args = parser.parse_args(argv)
    games = []
    for part in args.games.split(";"):
        winners, fs = part.rsplit(",", 1)
        games.append((list(winners.strip()), fs.strip()))
    m = analyze_match(games)
    print(json.dumps({
        "advice": advice_for(m, args.player),
        "why_winner_won": why_winner_won(m),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
