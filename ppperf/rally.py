"""Point-event detection on PingPod replay video: motion + scoreboard.

Two complementary signals, both verified on the public sample clip
(2026-11-25, manually labeled ground truth):

1. SCOREBOARD DIGIT CHANGES mark points with a winner side, at frame
   precision: in the sample the right score flipped 12 -> 13 at t=17.9s
   (digit-zone pixel diff). But the scoreboard is updated by a person
   pressing a button, so it LAGS the actual winning stroke (in the
   sample the decisive ball was at ~8.6-8.9s and the flip at 17.9s, a
   ~9s lag) - and casual rallies never change it. Because the lag is
   unbounded, burst+flip pairing produces UNVERIFIED candidate windows,
   not validated point clips.
2. MOTION ENERGY (whole-frame pixel diff, scoreboard masked) finds
   candidate rally activity, but with false positives from walking
   (a 22.3-22.9s walking stretch crossed the naive threshold).

So the pairing is the product: a point event = a scoreboard change plus
the motion burst that precedes it; the point clip is cut around the
MOTION burst, not around the scoreboard change.

Manually labeled ground truth for the sample clip (26.2s, score 18-12
going to 18-13) lives in docs/video-first-mvp.md. Honest status: the
signals and pairing work on one clip from one camera; walking-vs-rally
discrimination still needs player-position gating. Not a general
rally detector yet.

Requires: ffmpeg for video loading. Tests run on synthetic series.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from dataclasses import dataclass, asdict
from pathlib import Path

import numpy as np


@dataclass
class MotionBurst:
    start: float  # seconds
    end: float
    peak: float


@dataclass
class PointEvent:
    clip_start: float  # motion-burst start (lead-in before the point)
    score_change_at: float  # when the scoreboard flipped
    side: str  # which score zone changed: "left" or "right"
    confidence: str  # "paired" when a motion burst precedes, else "score-only"


def find_motion_bursts(
    series: np.ndarray, fps: int, thr_mult: float = 2.0, min_len_s: float = 0.3
) -> list[MotionBurst]:
    """Contiguous above-threshold segments of a motion-energy series."""
    thr = float(series.mean() + thr_mult * series.std())
    bursts: list[MotionBurst] = []
    start = None
    for i, v in enumerate(series):
        if v > thr and start is None:
            start = i
        elif v <= thr and start is not None:
            if (i - start) / fps >= min_len_s:
                seg = series[start:i]
                bursts.append(MotionBurst(start / fps, i / fps, float(seg.max())))
            start = None
    if start is not None and (len(series) - start) / fps >= min_len_s:
        seg = series[start:]
        bursts.append(MotionBurst(start / fps, len(series) / fps, float(seg.max())))
    return bursts


def find_score_changes(cell_series: np.ndarray, fps: int, diff_thr: float = 8.0) -> list[float]:
    """Times when a scoreboard digit zone changes (frame-to-frame diff)."""
    d = np.abs(np.diff(cell_series, axis=0)).mean(axis=tuple(range(1, cell_series.ndim)))
    return [(i + 1) / fps for i, v in enumerate(d) if v > diff_thr]


def collapse_changes(change_times: list[float], gap_s: float = 1.0) -> list[float]:
    """One event per score flip: a digit transition animates over several
    frames (the sample's 12->13 flip fired diffs from 17.9s to 18.5s), so
    raw change times within gap_s collapse to their first."""
    out: list[float] = []
    for t in change_times:
        if not out or t - out[-1] > gap_s:
            out.append(t)
    return out


def pair_points(
    change_times: list[float],
    bursts: list[MotionBurst],
    side: str,
    max_lag_s: float = 6.0,
    motion: np.ndarray | None = None,
    fps: int = 10,
) -> list[PointEvent]:
    """Pair each scoreboard change with the motion burst that precedes it.

    Fallback when no high-threshold burst pairs: a real point's strokes
    can sit below the strict burst threshold (the sample's winning point
    peaked at 3.7 vs the 2-sigma gate 3.8), so scan back from the change
    for the last frame below the motion mean and start the clip there.
    """
    events: list[PointEvent] = []
    for t in change_times:
        preceding = [b for b in bursts if b.end <= t and t - b.end <= max_lag_s]
        if preceding:
            b = max(preceding, key=lambda b: b.end)
            events.append(PointEvent(round(b.start, 1), round(t, 1), side, "paired"))
        elif motion is not None and len(motion):
            # scan back while motion stays above a below-baseline gate;
            # the clip starts where motion last sat at rest
            gate = float(motion.mean()) * 0.6
            i = min(int(t * fps), len(motion)) - 1
            lo = max(0, i - int(max_lag_s * fps))
            start = t
            while i > lo and motion[i] > gate:
                i -= 1
            if i > lo:
                start = (i + 1) / fps
            events.append(PointEvent(round(start, 1), round(t, 1), side, "score+low-motion"))
        else:
            events.append(PointEvent(round(t, 1), round(t, 1), side, "score-only"))
    return events


def scaled_size(src_w: int, src_h: int, width: int = 960) -> tuple[int, int]:
    """Output (width, height) that keeps the source aspect ratio.

    Height is rounded to an even number. Before 2026-11-28 the height was
    derived as if every source were 1920 wide, which squashed 720p input and
    made analyze() crash on anything that was not 1080 high.
    """
    if src_w <= 0 or src_h <= 0:
        raise ValueError("source has no video size")
    height = max(2, int(round(src_h * width / src_w / 2)) * 2)
    return width, height


def probe_display_size(video: Path) -> tuple[int, int]:
    """(width, height) as displayed: rotation metadata (phone clips) applied."""
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height:stream_tags=rotate:stream_side_data=rotation",
         "-of", "json", str(video)],
        capture_output=True, text=True, check=True)
    streams = json.loads(probe.stdout).get("streams") or []
    if not streams:
        raise ValueError(f"no video stream in {video}")
    st = streams[0]
    w, h = int(st["width"]), int(st["height"])
    rot = 0
    for sd in st.get("side_data_list") or []:
        rot = sd.get("rotation", rot)
    rot = (st.get("tags") or {}).get("rotate", rot)
    try:
        rot = int(float(rot))
    except (TypeError, ValueError):
        rot = 0
    if abs(rot) % 180 == 90:
        w, h = h, w
    return w, h


def stream_gray_frames(video: Path, fps: int = 10, width: int = 960):
    """Yield downscaled grayscale frames via ffmpeg (one at a time; a full
    clip of float32 frames OOMs, so analysis must stream). Works for any
    source size or orientation; frames keep the source aspect ratio."""
    width, height = scaled_size(*probe_display_size(video), width)
    proc = subprocess.Popen(
        ["ffmpeg", "-loglevel", "error", "-i", str(video), "-vf", f"fps={fps},scale={width}:{height}",
         "-f", "rawvideo", "-pix_fmt", "gray", "-"],
        stdout=subprocess.PIPE)
    n = width * height
    try:
        while True:
            buf = proc.stdout.read(n)
            if len(buf) < n:
                break
            yield np.frombuffer(buf, dtype=np.uint8).reshape(height, width).astype(np.float32)
    finally:
        proc.stdout.close()
        proc.wait()


# The only score zone analyze() watches. Points won by the other side are
# NOT detected, so nothing downstream may count "points lost by the left
# player" as if the timeline were complete.
SIDES_MONITORED = ("right",)


def analyze(video: Path, fps: int = 10, width: int = 960) -> dict:
    motion: list[float] = []
    cell_diffs: list[float] = []
    prev = None
    sb = None
    y1 = x1 = x2 = 0
    n_frames = 0
    for frame in stream_gray_frames(video, fps, width):
        if sb is None:
            # scoreboard mask + right-score digit zone, scaled from the 1080p
            # calibration (272,0,105,85) to the ACTUAL frame size. The zone
            # only means something on the camera it was calibrated on.
            h, w = frame.shape
            sb = np.zeros((h, w), bool)
            sb[0 : int(h * 0.12), int(w * 0.01) : int(w * 0.26)] = True
            sx, sy = w / 1920, h / 1080
            y1, x1, x2 = max(1, round(85 * sy)), round(272 * sx), max(round(272 * sx) + 1, round(377 * sx))
        if prev is not None:
            d = np.abs(frame - prev)
            d[sb] = 0.0
            motion.append(float(d.mean()))
            cell_diffs.append(float(np.abs(frame[0:y1, x1:x2] - prev[0:y1, x1:x2]).mean()))
        prev = frame
        n_frames += 1
    motion_a = np.array(motion)
    raw_changes = [t for t, v in zip(((i + 1) / fps for i in range(len(cell_diffs))), cell_diffs) if v > 8.0]
    changes = collapse_changes(raw_changes)
    bursts = find_motion_bursts(motion_a, fps) if len(motion_a) else []
    events = pair_points(changes, bursts, side="right", motion=motion_a, fps=fps)
    return {
        "duration_s": round(n_frames / fps, 1),
        "motion_bursts": [asdict(b) for b in bursts],
        "score_changes_right": changes,
        "sides_monitored": list(SIDES_MONITORED),
        "point_events": [asdict(e) for e in events],
    }


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--video", type=Path, required=True)
    args = p.parse_args()
    print(json.dumps(analyze(args.video), indent=2))


if __name__ == "__main__":
    main()
