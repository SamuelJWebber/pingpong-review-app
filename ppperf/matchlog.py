"""Point-sequence analytics for one table tennis match.

Input is the ordered list of point winners per game plus who served first.
Serve rotation follows the standard rule: two serves each, alternating;
from deuce (both players at target-1) one serve each. The model assigns a
server to every point, which turns a bare score into serve/receive splits.

This is the "explaining why people win" layer at the level score data
supports: serve vs receive effectiveness, scoring runs, comebacks, deuce
record. It says nothing about technique; that needs video/charting
(PongLens or DataTT) on top of the same match.

Data sources for real logs: PingPod scoreboard matches (scores recorded as
players compete, per the MLTT/PingPod SPINDEX announcement), DataTT manual
charting, or PongLens automatic scoring from a replay video.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass, field, asdict
from typing import Any, Sequence

PLAYERS = ("A", "B")


def other(p: str) -> str:
    return "B" if p == "A" else "A"


def assign_servers(winners: Sequence[str], first_server: str, target: int = 11) -> list[str]:
    """Assign a server to each point using the 2-serves / deuce-1-serve rule."""
    servers: list[str] = []
    a = b = 0
    current = first_server
    streak = 0
    for w in winners:
        servers.append(current)
        if w == "A":
            a += 1
        else:
            b += 1
        streak += 1
        deuce_mode = a >= target - 1 and b >= target - 1
        if streak >= (1 if deuce_mode else 2):
            current = other(current)
            streak = 0
    return servers


def game_score(winners: Sequence[str]) -> tuple[int, int]:
    return winners.count("A"), winners.count("B")


def decided_at(winners: Sequence[str], target: int = 11) -> int | None:
    """Number of points after which the game is first decided, or None.

    A game is decided the first time one player has `target` or more points
    and leads by two.
    """
    a = b = 0
    for i, w in enumerate(winners, 1):
        if w not in PLAYERS:
            raise ValueError(f"unknown point winner {w!r}; use 'A' or 'B'")
        if w == "A":
            a += 1
        else:
            b += 1
        if max(a, b) >= target and abs(a - b) >= 2:
            return i
    return None


def is_complete(winners: Sequence[str], target: int = 11) -> bool:
    """True only for a game that ends exactly when it is decided.

    Before 2026-11-28 a sequence with points recorded AFTER the game was
    decided also passed (15-3, or 11-5 plus one more point). Such a log is a
    charting error, and the extra points shifted serve/receive totals.
    """
    return decided_at(winners, target) == len(winners)


def longest_run(winners: Sequence[str], player: str) -> int:
    best = cur = 0
    for w in winners:
        cur = cur + 1 if w == player else 0
        best = max(best, cur)
    return best


def biggest_deficit_overcome(winners: Sequence[str], winner: str) -> int:
    """Largest deficit the eventual winner faced at any point."""
    a = b = 0
    worst = 0
    for w in winners:
        if w == "A":
            a += 1
        else:
            b += 1
        lead = (a - b) if winner == "A" else (b - a)
        worst = min(worst, lead)
    return -worst


@dataclass
class SideStats:
    serve_won: int = 0
    serve_total: int = 0
    receive_won: int = 0
    receive_total: int = 0
    longest_run: int = 0

    @property
    def serve_win_pct(self) -> float | None:
        return round(100.0 * self.serve_won / self.serve_total, 1) if self.serve_total else None

    @property
    def receive_win_pct(self) -> float | None:
        return round(100.0 * self.receive_won / self.receive_total, 1) if self.receive_total else None


@dataclass
class GameStats:
    score: tuple[int, int]
    winner: str
    deuce: bool
    sides: dict[str, SideStats]
    comeback_from: int  # points the winner trailed by at worst


@dataclass
class MatchStats:
    games: list[GameStats]
    winner: str | None  # None when the games are level (match not decided)
    game_score: tuple[int, int]
    sides: dict[str, SideStats]


def analyze_game(winners: Sequence[str], first_server: str, target: int = 11) -> GameStats:
    n = decided_at(winners, target)
    if n is None:
        raise ValueError("incomplete game")
    if n != len(winners):
        raise ValueError(
            f"{len(winners) - n} point(s) recorded after the game was decided at point {n}")
    servers = assign_servers(winners, first_server, target)
    sides = {p: SideStats() for p in PLAYERS}
    for w, s in zip(winners, servers):
        sides[s].serve_total += 1
        sides[other(s)].receive_total += 1
        if w == s:
            sides[s].serve_won += 1
        else:
            sides[other(s)].receive_won += 1
    for p in PLAYERS:
        sides[p].longest_run = longest_run(winners, p)
    a, b = game_score(winners)
    winner = "A" if a > b else "B"
    return GameStats(
        score=(a, b),
        winner=winner,
        deuce=(a >= target - 1 and b >= target - 1),
        sides=sides,
        comeback_from=biggest_deficit_overcome(winners, winner),
    )


def analyze_match(games: Sequence[tuple[Sequence[str], str]]) -> MatchStats:
    """games: list of (winners, first_server) per game, in order."""
    stats = [analyze_game(w, fs) for w, fs in games]
    match_sides = {p: SideStats() for p in PLAYERS}
    game_wins = {"A": 0, "B": 0}
    for g in stats:
        game_wins[g.winner] += 1
        for p in PLAYERS:
            s, ms = g.sides[p], match_sides[p]
            ms.serve_won += s.serve_won
            ms.serve_total += s.serve_total
            ms.receive_won += s.receive_won
            ms.receive_total += s.receive_total
            ms.longest_run = max(ms.longest_run, s.longest_run)
    winner = None if game_wins["A"] == game_wins["B"] else ("A" if game_wins["A"] > game_wins["B"] else "B")
    return MatchStats(
        games=stats,
        winner=winner,
        game_score=(game_wins["A"], game_wins["B"]),
        sides=match_sides,
    )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--games",
        required=True,
        help="Semicolon-separated games; each game is winners-string,first-server "
        "(e.g. 'AABABAAAA,A;BBAABBBABABB,B')",
    )
    args = parser.parse_args(argv)
    games: list[tuple[list[str], str]] = []
    for part in args.games.split(";"):
        winners, fs = part.rsplit(",", 1)
        games.append((list(winners.strip()), fs.strip()))
    m = analyze_match(games)
    print(json.dumps(asdict(m), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
