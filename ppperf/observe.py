"""What the mistake engine can actually observe from replay video.

Per-frame features computed honestly from pixel motion only:

- motion centroid (x, y): WHERE the largest movement is. A player
  moving to the ball shows up as a centroid shift; verified against
  hand-labeled frames on two clips (docs/video-first-mvp.md).
- motion area: how much of the frame is moving (rally vs idle).
- centroid speed: a gross movement-intensity proxy (footwork-adjacent,
  NOT footwork: no feet are resolved).

What this does NOT observe at PingPod's fixed wide 1080p angle (all
verified against real frames, not assumed): the ball during play (a
few px + motion blur), paddle angle, spin, contact point, footwork
detail. Those stay abstained.

Requires: ffmpeg. Tests run on synthetic masks.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass, asdict
from pathlib import Path

import numpy as np

from .rally import stream_gray_frames

DIFF_THR = 25  # pixel-diff (0-255) above which a pixel counts as moving


@dataclass
class FrameFeatures:
    t: float
    area: int  # moving pixels
    cx: float | None  # motion centroid, fraction of width (None when idle)
    cy: float | None  # fraction of height


def diff_mask(a: np.ndarray, b: np.ndarray, thr: int = DIFF_THR) -> np.ndarray:
    return np.abs(a - b) > thr


def centroid(mask: np.ndarray) -> tuple[float, float] | None:
    """(x, y) centroid as fractions of frame size; None when mask is empty."""
    n = int(mask.sum())
    if n < 50:  # below this a centroid is noise
        return None
    ys, xs = np.nonzero(mask)
    return float(xs.mean() / mask.shape[1]), float(ys.mean() / mask.shape[0])


def features_series(
    video: Path, fps: int = 10, width: int = 960, scoreboard: tuple[float, float, float, float] = (0.01, 0.0, 0.26, 0.12)
) -> list[FrameFeatures]:
    """Stream per-frame motion features; scoreboard region excluded."""
    out: list[FrameFeatures] = []
    prev = None
    sb = None
    for i, frame in enumerate(stream_gray_frames(video, fps, width)):
        if sb is None:
            h, w = frame.shape
            x0, y0, x1, y1 = scoreboard
            sb = np.zeros((h, w), bool)
            sb[int(h * y0) : int(h * y1), int(w * x0) : int(w * x1)] = True
        if prev is not None:
            m = diff_mask(prev, frame)
            m[sb] = False
            c = centroid(m)
            # i is the index of the CURRENT frame, so its time is i / fps.
            # (Until 2026-11-28 this was (i + 1) / fps, one sample late and
            # 0.1 s out of step with ppperf.rally at the default 10 fps.)
            out.append(FrameFeatures(round(i / fps, 1), int(m.sum()),
                                     round(c[0], 3) if c else None, round(c[1], 3) if c else None))
        prev = frame
    return out


def centroid_speed(features: list[FrameFeatures]) -> list[float]:
    """Per-frame centroid displacement (fraction of frame), None-centroid gaps skipped."""
    speeds: list[float] = []
    last = None
    for f in features:
        if f.cx is None:
            last = None
            continue
        if last is not None:
            speeds.append(round(((f.cx - last[0]) ** 2 + (f.cy - last[1]) ** 2) ** 0.5, 4))
        last = (f.cx, f.cy)
    return speeds


def summarize(features: list[FrameFeatures]) -> dict:
    areas = [f.area for f in features]
    active = [f for f in features if f.cx is not None]
    return {
        "frames": len(features),
        "mean_area": round(float(np.mean(areas)), 1) if areas else 0,
        "active_share": round(len(active) / len(features), 2) if features else 0,
        "mean_centroid": [round(float(np.mean([f.cx for f in active])), 3),
                          round(float(np.mean([f.cy for f in active])), 3)] if active else None,
    }


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--video", type=Path, required=True)
    p.add_argument("--csv", action="store_true", help="print per-frame CSV instead of summary JSON")
    args = p.parse_args()
    feats = features_series(args.video)
    if args.csv:
        print("t,area,cx,cy")
        for f in feats:
            print(f"{f.t},{f.area},{f.cx if f.cx is not None else ''},{f.cy if f.cy is not None else ''}")
    else:
        print(json.dumps({"summary": summarize(feats),
                          "centroid_speed_mean": round(float(np.mean(centroid_speed(feats))), 4) if centroid_speed(feats) else None}, indent=2))


if __name__ == "__main__":
    main()
