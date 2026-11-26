"""Read PingPod's in-frame scoreboard from replay video.

PingPod replays are fixed-camera 1080p30 MP4s, and the pod's digital
scoreboard is visible in-frame (verified 2026-11-25 on a public sample
clip: big white digits on a blue panel, plus player names). OCR of the
two big score digits turns a replay into a point timeline: every accepted
score increment is a point event with a winner side.

This is the video-first ingest: point segmentation and winner sequence
come from the video itself, not manual charting. Serve attribution is NOT
observable from the scoreboard, so serve/receive splits need the first
server recorded another way (scoreboard app, charting, or watching).

Method: per-digit-zone preprocessing (white-digit threshold, invert,
upscale) then tesseract with a digit whitelist. Geometry is per-camera
calibration: PingPod cameras are fixed, so one calibration per pod/camera
works across clips from that setup.

Measured status (2026-11-25, sample clip): some digits read stably (the
right-side 12), others do not (the left-side 18 misread as 1/5/6/8/16
across settings; dilation made it worse). Reliable score reading needs
digit template matching against the fixed font/position, not tesseract -
that is the next iteration. The small games digits are also unreliable
and left out. SUPERSEDED 2026-11-25: ppperf.scoretm (digit template matching) reads
both fixture panels exactly; this tesseract path stays as the measured
negative result and its zone preprocessing/calibration types, which
scoretm reuses.

Requires: ffmpeg + tesseract binaries. Offline tests run on a saved
panel-crop fixture; the video timeline runs only against real footage
(manual/integration use).
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import tempfile
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any, Sequence

from PIL import Image, ImageOps


@dataclass
class ScoreboardCal:
    """Per-camera calibration, in full-frame pixels."""

    name: str
    frame_w: int
    frame_h: int
    panel: tuple[int, int, int, int]  # x, y, w, h
    big_left: tuple[int, int, int, int]
    big_right: tuple[int, int, int, int]


# Calibrated 2026-11-25 against the public sample clip
# (app.pingpod.com/replays/6c63310f-..., "East 86th - Private Pod", camera1).
# Verified reads: 18 and 12 on the t=5s frame.
PINGPOD_SAMPLE_1080P = ScoreboardCal(
    name="pingpod-sample-east86-camera1",
    frame_w=1920,
    frame_h=1080,
    panel=(0, 0, 460, 230),
    big_left=(50, 0, 170, 85),
    # x-range tightened 2026-11-25: the old (270,0,390,85) box caught the
    # 'G' of the GPOD logo (verified on the thresholded mask); digits
    # occupy panel x 288-362 in both labeled frames.
    big_right=(272, 0, 105, 85),
)

_DIGITS = "0123456789"


def _prep_zone(img: Image.Image, box: tuple[int, int, int, int]) -> Image.Image:
    x, y, w, h = box
    zone = img.crop((x, y, x + w, y + h)).convert("RGB")
    # 2x smooth upscale BEFORE thresholding: thin digit edges survive OCR
    # (verified 2026-11-25; thresholding native-res pixels loses strokes)
    zone = zone.resize((w * 2, h * 2), Image.LANCZOS)
    w, h = zone.size
    px = zone.load()
    out = Image.new("L", (w, h), 0)
    op = out.load()
    for yy in range(h):
        for xx in range(w):
            r, g, b = px[xx, yy]
            if r > 180 and g > 180 and b > 180 and abs(r - g) < 40 and abs(g - b) < 40:
                op[xx, yy] = 255
    inv = ImageOps.invert(out)
    inv = inv.resize((w * 3, h * 3))
    return ImageOps.expand(inv, 30, 255)


def _ocr_digits(zone: Image.Image) -> int | None:
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
        zone.save(f.name)
        r = subprocess.run(
            ["tesseract", f.name, "-", "--psm", "7",
             "-c", f"tessedit_char_whitelist={_DIGITS}"],
            capture_output=True, text=True, timeout=30,
        )
    Path(f.name).unlink(missing_ok=True)
    text = r.stdout.strip()
    return int(text) if re.fullmatch(r"\d{1,2}", text) else None


def read_score(frame: Image.Image, cal: ScoreboardCal) -> tuple[int | None, int | None]:
    """OCR the two big score digits. Returns (left, right), each None on failure.

    Accepts either a full frame (cal.frame_w x cal.frame_h) or a panel
    crop (cal.panel w x h). JPEG-compressed inputs degrade thin digit
    edges and can misread; prefer lossless frames (verified 2026-11-25).
    """
    if frame.size == (cal.panel[2], cal.panel[3]):
        ox, oy = -cal.panel[0], -cal.panel[1]
    elif frame.size != (cal.frame_w, cal.frame_h):
        frame = frame.resize((cal.frame_w, cal.frame_h))
        ox = oy = 0
    else:
        ox = oy = 0

    def shift(box):
        x, y, w, h = box
        return (x + ox, y + oy, w, h)

    return _ocr_digits(_prep_zone(frame, shift(cal.big_left))), _ocr_digits(_prep_zone(frame, shift(cal.big_right)))


def extract_panel_frames(video: Path, cal: ScoreboardCal, fps: int, out_dir: Path) -> list[Path]:
    x, y, w, h = cal.panel
    subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(video), "-vf",
         f"crop={w}:{h}:{x}:{y},fps={fps}", str(out_dir / "p%05d.png"), "-y"],
        check=True,
    )
    return sorted(out_dir.glob("p*.png"))


def score_timeline(video: Path, cal: ScoreboardCal = PINGPOD_SAMPLE_1080P, fps: int = 1) -> dict[str, Any]:
    """OCR the score at `fps` samples/second and derive point events.

    A point event is an accepted increment of exactly +1 on one side with
    the other side unchanged, against the last accepted read. Reads that
    fail OCR or violate that shape are skipped and counted, so coverage is
    honest rather than smoothed over.
    """
    with tempfile.TemporaryDirectory() as td:
        frames = extract_panel_frames(video, cal, fps, Path(td))
        reads: list[dict[str, Any]] = []
        events: list[dict[str, Any]] = []
        last: tuple[int, int] | None = None
        invalid = 0
        for i, fp in enumerate(frames):
            score = read_score(Image.open(fp), cal)
            t = round(i / fps, 2)
            reads.append({"t": t, "left": score[0], "right": score[1]})
            if score[0] is None or score[1] is None:
                invalid += 1
                continue
            cur = (score[0], score[1])
            if last is None:
                last = cur
                continue
            dl, dr = cur[0] - last[0], cur[1] - last[1]
            if (dl, dr) in [(1, 0), (0, 1)]:
                events.append({"t": t, "winner_side": "left" if dl == 1 else "right",
                               "score_after": list(cur)})
                last = cur
            elif (dl, dr) == (0, 0):
                pass
            else:
                invalid += 1  # skipped non-incremental transition; keep last
        return {
            "video": str(video),
            "calibration": cal.name,
            "samples": len(reads),
            "unusable_reads": invalid,
            "final_score_read": reads[-1] if reads else None,
            "point_events": events,
            "reads": reads,
            "limits": [
                "serve attribution not observable from scoreboard; winners sequence only",
                "per-camera calibration required; verified only on the sample clip's camera",
                "OCR errors possible on motion/glare frames; non-incremental transitions are skipped, not guessed",
            ],
        }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", required=True, help="PingPod replay MP4 (see ppperf.replay --download)")
    parser.add_argument("--fps", type=int, default=1, help="OCR samples per second (default 1)")
    args = parser.parse_args(argv)
    print(json.dumps(score_timeline(Path(args.video), fps=args.fps), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
