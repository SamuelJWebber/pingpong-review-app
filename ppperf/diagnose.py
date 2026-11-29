"""Point-by-point diagnostic REPORT SCHEMA: clip + facts + review prompt.

This is a report-schema prototype for the product the user described
(2026-11-25): every detected point gets a candidate clip window, the
observable facts, and a generic review checklist. It is NOT a
mistake-coaching engine. Real cause attribution needs coach-labeled
validation (docs/validation-plan.md) and richer observable features
(ppperf.observe).

The honesty contract, enforced by construction:

- OBSERVABLE facts come only from the pipeline: who won (from the
  scoreboard flip), the score context, and a CANDIDATE clip window.
- The candidate window is UNVERIFIED. Its boundaries come from a
  motion burst plus a scoreboard flip, and the scoreboard is updated by
  a person pressing a button, so the flip is a DELAYED OUTCOME MARKER,
  not a rally boundary. On the sample clip the paired window
  (14.4-17.9s) showed walking/ready, and the decisive exchange was
  earlier and unscored (6.9-8.5s). The window may include walking and
  may miss the rally; nothing here claims point duration or rally
  shape (quick vs extended), and no drill is derived from such a shape.
- The review prompt is a GENERIC checklist; nothing here claims to
  know WHY a point ended the way it did.
- Stroke-level cause (paddle angle, spin, contact) has not been
  demonstrated by our current method at PingPod's fixed wide 1080p
  angle and always abstains. That is a limit of what we have shown,
  not a universal claim about the camera.
- A lost point is not automatically the loser's mistake; the winner can
  force it.

Scope measured 2026-11-25: schema exercised on ONE hand-labeled point on
ONE clip from ONE camera. That is annotation of a prototype, not a
validated model.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any, Sequence

from .rally import PointEvent, analyze as analyze_video


@dataclass
class PointDiagnosis:
    index: int
    clip_start: float
    clip_end: float
    winner_side: str
    loser_side: str
    observable: list[str]
    review_prompts: list[str]  # GENERIC checklist, not inferred causes
    confidence: str  # "facts-only" | "abstained"
    abstain_reason: str | None


def other(side: str) -> str:
    return {"left": "right", "right": "left"}[side]


def diagnose_point(
    event: PointEvent, index: int, score_after: tuple[int, int] | None
) -> PointDiagnosis:
    observable = [f"{event.side} won the point"]
    if score_after:
        observable.append(f"score after: {score_after[0]}-{score_after[1]}")
    observable.append(
        f"candidate window {event.clip_start:.1f}s-{event.score_change_at:.1f}s "
        "(motion before the score flip) - UNVERIFIED: may include walking/"
        "ready and may miss the decisive exchange"
    )
    observable.append(
        "score flip is a delayed outcome marker (a person presses the "
        "button), not a rally boundary"
    )
    confidence = "facts-only"
    abstain_reason = None
    if event.confidence == "score-only":
        observable.append("no matching motion found; window is the score flip only")
        confidence = "abstained"
        abstain_reason = "no motion evidence for this point; outcome only"

    review_prompts = [
        "generic checklist: watch the candidate clip and tag what "
        "actually ended the point",
        "stroke-level cause (paddle angle, spin, contact) has not been "
        "demonstrated by our current method at this camera angle - "
        "abstaining on technique",
    ]
    return PointDiagnosis(
        index, event.clip_start, event.score_change_at, event.side, other(event.side),
        observable, review_prompts, confidence, abstain_reason,
    )


def review_queue(diagnoses: Sequence[PointDiagnosis]) -> list[int]:
    """Indices of detected points awaiting human review.

    Every detected point needs a person to watch the candidate clip and
    tag the cause; the pipeline does not rank or shape them.
    """
    return [d.index for d in diagnoses]


def match_report(video: Path, player_side: str = "left") -> dict[str, Any]:
    """Full video -> point events -> per-point diagnoses -> report data."""
    analysis = analyze_video(video)
    events = [PointEvent(**e) for e in analysis["point_events"]]
    diagnoses: list[PointDiagnosis] = []
    for i, ev in enumerate(events, 1):
        diagnoses.append(diagnose_point(ev, i, None))
    lost = [d for d in diagnoses if d.loser_side == player_side]
    monitored = list(analysis.get("sides_monitored") or ["right"])
    one_sided = set(monitored) != {"left", "right"}
    return {
        "video": str(video),
        "player_side": player_side,
        "points_detected": len(diagnoses),
        "sides_monitored": monitored,
        # A count of the player's lost points needs every point in the
        # timeline. With one score zone watched it is unknown, not zero.
        "points_lost_by_player": None if one_sided else len(lost),
        "one_sided_note": (
            f"Only the {' and '.join(monitored)} score zone is watched, so points won by the "
            "other side are not detected. The point list is incomplete and no count of points "
            "won or lost by a player can be read from it."
        ) if one_sided else None,
        "diagnoses": [asdict(d) for d in diagnoses],
        "review_queue": review_queue(lost or diagnoses),
        "scope_note": (
            "Report-schema prototype exercised on one hand-labeled point on "
            "one clip from one camera. Clip windows are UNVERIFIED candidates "
            "(on the sample, the window showed walking/ready and the decisive "
            "exchange was earlier and unscored); the score flip is a delayed "
            "outcome marker, not a rally boundary. Review prompts are GENERIC, "
            "not inferred causes or personalization; technique-level cause is "
            "not demonstrated by our current method. Coach-labeled validation "
            "on unseen matches required before any accuracy claim "
            "(docs/validation-plan.md)."
        ),
    }


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--video", type=Path, required=True)
    p.add_argument("--player-side", default="left", choices=["left", "right"])
    args = p.parse_args()
    print(json.dumps(match_report(args.video, args.player_side), indent=2))


if __name__ == "__main__":
    main()
