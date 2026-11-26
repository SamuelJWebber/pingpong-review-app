"""Client + parser for the public SPINDEX ratings API (spindex.mltt.com).

SPINDEX is MLTT's rating system, integrated with PingPod via PodPlay since
Oct 2026: linked players can record rated singles matches during ordinary
PingPod reservations, and PodPlay submits results automatically.

Public JSON endpoints (no auth, verified 2026-11-25 with plain HTTP):
  GET /api/public/players/{spindexId}/rating-history
  GET /api/public/players/{spindexId}/results

Live fetch is MANUAL ONLY from the CLI; tests run offline on saved fixtures.
"""

from __future__ import annotations

import argparse
import json
import urllib.request
from dataclasses import dataclass, field, asdict
from typing import Any, Sequence

BASE = "https://spindex.mltt.com/api/public/players"

HEADERS = {"Accept": "application/json", "User-Agent": "ppperf-research/0.2"}


@dataclass
class RatingEvent:
    date: str
    old_rating: int
    new_rating: int
    rating_change: int
    event_name: str | None


@dataclass
class MatchResult:
    date: str
    event_name: str
    event_type: str | None
    result: str  # "Won" / "Lost" as recorded for the profile owner
    opponent: str
    opponent_spindex_id: str
    own_rating_after: int
    opponent_rating_before: int
    ratings_delta: int | None
    game_scores: dict[str, Any] = field(default_factory=dict)
    scores_encoding: str = (
        "partially verified 2026-11-25: the official UI shows these values "
        "verbatim in its SCORES column (e.g. '-14, -10, 6, 6, 6'); sign "
        "matches game outcome (verified against Game Overview 3W/2L for "
        "the same match); magnitude semantics unclear even in the UI"
    )


def _get(path: str) -> Any:
    req = urllib.request.Request(BASE + path, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_rating_history(spindex_id: str) -> list[dict[str, Any]]:
    return _get(f"/{spindex_id}/rating-history")


def fetch_results(spindex_id: str) -> list[dict[str, Any]]:
    return _get(f"/{spindex_id}/results")


def parse_rating_history(rows: list[dict[str, Any]]) -> list[RatingEvent]:
    out = []
    for r in rows:
        out.append(
            RatingEvent(
                date=r.get("date", ""),
                old_rating=int(r.get("oldRating", 0)),
                new_rating=int(r.get("newRating", 0)),
                rating_change=int(r.get("ratingChange", 0)),
                event_name=r.get("eventName"),
            )
        )
    return out


def parse_results(rows: list[dict[str, Any]], spindex_id: str) -> list[MatchResult]:
    """Normalize one player's results list from the profile owner's perspective."""
    out = []
    for r in rows:
        winner, loser = r.get("winner") or {}, r.get("loser") or {}
        if winner.get("spindexId") == spindex_id:
            own, opp, result = winner, loser, "Won"
        else:
            own, opp, result = loser, winner, "Lost"
        out.append(
            MatchResult(
                date=r.get("date", ""),
                event_name=(r.get("event") or {}).get("name", ""),
                event_type=(r.get("event") or {}).get("type"),
                result=result,
                opponent=f"{opp.get('firstName', '')} {opp.get('lastName', '')}".strip(),
                opponent_spindex_id=opp.get("spindexId", ""),
                own_rating_after=int(own.get("finalRating", 0)),
                opponent_rating_before=int(opp.get("initialRating", 0)),
                ratings_delta=r.get("ratingsDelta"),
                game_scores=r.get("scores") or {},
            )
        )
    return out


def diff_snapshots(old: dict[str, Any], new: dict[str, Any]) -> dict[str, Any]:
    """Compare two saved profile snapshots (from --json CLI output).

    This is the new-rated-match detector: once a player has linked SPINDEX
    to PingPod and plays rated matches, polling the public endpoints and
    diffing snapshots surfaces new matches and rating moves without
    re-reading history. Snapshot keys: 'results' (list) and
    'rating_history' (list), plus 'current_rating'.
    """
    def key(r: dict[str, Any]) -> tuple:
        return (r.get("date"), r.get("opponent_spindex_id"), r.get("event_name"))

    old_keys = {key(r) for r in old.get("results", [])}
    new_matches = [r for r in new.get("results", []) if key(r) not in old_keys]
    return {
        "new_matches": new_matches,
        "new_match_count": len(new_matches),
        "rating_before": old.get("current_rating"),
        "rating_after": new.get("current_rating"),
        "rating_delta": (
            (new.get("current_rating") or 0) - (old.get("current_rating") or 0)
            if old.get("current_rating") is not None and new.get("current_rating") is not None
            else None
        ),
    }


def snapshot(spindex_id: str) -> dict[str, Any]:
    hist = parse_rating_history(fetch_rating_history(spindex_id))
    results = parse_results(fetch_results(spindex_id), spindex_id)
    return {
        "player": spindex_id,
        "current_rating": current_rating(hist),
        "rating_history": [asdict(e) for e in hist],
        "record": record_summary(results),
        "results": [asdict(r) for r in results],
    }


def current_rating(history: list[RatingEvent]) -> int | None:
    if not history:
        return None
    latest = max(history, key=lambda e: e.date)
    return latest.new_rating


def record_summary(results: list[MatchResult]) -> dict[str, Any]:
    wins = sum(1 for r in results if r.result == "Won")
    losses = sum(1 for r in results if r.result == "Lost")
    return {
        "matches": len(results),
        "wins": wins,
        "losses": losses,
        "win_rate_pct": round(100.0 * wins / len(results), 1) if results else None,
        "coverage_note": "SPINDEX-rated matches only; unrated PingPod play is not recorded",
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--player", help="SPINDEX id, e.g. the id shown in a player profile URL")
    parser.add_argument("--diff", nargs=2, metavar=("OLD", "NEW"),
                        help="diff two saved snapshot JSON files (offline)")
    args = parser.parse_args(argv)
    if args.diff:
        old = json.loads(open(args.diff[0], encoding="utf-8").read())
        new = json.loads(open(args.diff[1], encoding="utf-8").read())
        print(json.dumps(diff_snapshots(old, new), indent=2))
        return 0
    if not args.player:
        parser.error("--player is required unless --diff is given")
    print(json.dumps(snapshot(args.player), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
