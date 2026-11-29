"""Template-matching score reader for PingPod's in-frame scoreboard.

Why this exists: ppperf.scoreboard showed tesseract is not reliable on
these digits (an 18 misread as 1/5/6/8/16 across settings). PingPod
cameras are fixed and the scoreboard font is fixed, so digit TEMPLATE
MATCHING is the right tool: build one binary mask per digit from labeled
frames, then classify each digit cell by mask agreement.

Measured status (2026-11-25, sample clip, one camera): with templates
built from the t=5s and t=22s frames (scores 18-12 and 18-13), both
frames read back correctly, including the 2-vs-3 discrimination that
tesseract kept missing. Validation so far covers digits {1,2,3,8} from
ONE camera and two scores. A per-camera template library over all ten
digits, and a second camera/pod to test how much geometry transfers, are
the known gaps - do not claim a general PingPod score reader yet.

Requires: Pillow + numpy. Offline tests run on saved panel-crop fixtures.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

from .scoreboard import PINGPOD_SAMPLE_1080P, ScoreboardCal

CELL = (40, 60)  # normalized digit-cell size (w, h)


def _white_mask(zone: Image.Image, thr: int = 180) -> np.ndarray:
    """Boolean mask of the white scoreboard digits in a zone crop."""
    a = np.asarray(zone.convert("RGB"), dtype=np.int16)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (r > thr) & (g > thr) & (b > thr) & (np.abs(r - g) < 40) & (np.abs(g - b) < 40)


def split_cells(mask: np.ndarray, min_col: int = 3) -> list[np.ndarray]:
    """Split a score zone's white-digit mask into per-digit cell masks.

    Cuts at whitespace column gaps. Returns cells left to right.
    """
    cols = mask.sum(axis=0)
    inked = cols > 0
    cells: list[np.ndarray] = []
    start = None
    for x in range(len(inked)):
        if inked[x] and start is None:
            start = x
        elif not inked[x] and start is not None:
            cells.append(mask[:, start:x])
            start = None
    if start is not None:
        cells.append(mask[:, start:])
    # trim rows and drop specks
    out = []
    for c in cells:
        rows = c.sum(axis=1) > 0
        if rows.sum() < 5 or c.shape[1] < min_col:
            continue
        out.append(c[rows][:, :])
    return out


def normalize(cell: np.ndarray) -> np.ndarray:
    img = Image.fromarray((cell * 255).astype(np.uint8)).resize(CELL, Image.LANCZOS)
    return np.asarray(img) > 127


def agreement(a: np.ndarray, b: np.ndarray) -> float:
    """Fraction of pixels where two normalized masks agree."""
    return float((a == b).mean())


def classify(cell: np.ndarray, templates: dict[str, np.ndarray]) -> tuple[str, float]:
    """Best-matching digit and its agreement score."""
    n = normalize(cell)
    best, score = "?", -1.0
    for digit, tmpl in templates.items():
        s = agreement(n, tmpl)
        if s > score:
            best, score = digit, s
    return best, score


def read_score_cells(
    panel: Image.Image, cal: ScoreboardCal, templates: dict[str, np.ndarray]
) -> dict:
    """Read both big-score zones; returns digits, agreement, and score ints."""
    out: dict = {}
    for side, box in (("left", cal.big_left), ("right", cal.big_right)):
        x, y, w, h = box
        mask = _white_mask(panel.crop((x, y, x + w, y + h)).resize((w * 2, h * 2), Image.LANCZOS))
        cells = split_cells(mask)
        digits = [classify(c, templates) for c in cells]
        out[side] = {
            "digits": "".join(d for d, _ in digits),
            "min_agreement": round(min((s for _, s in digits), default=0.0), 3),
        }
    for side in ("left", "right"):
        d = out[side]["digits"]
        out[side]["score"] = int(d) if d.isdigit() else None
    return out


def build_templates(labeled: list[tuple[Image.Image, tuple[int, int, int, int], str]]) -> dict[str, np.ndarray]:
    """Build one template per digit from (panel, zone_box, label) examples.

    label is the known zone content, e.g. "18"; cells are split left to
    right and paired with label characters. Multiple examples per digit
    are averaged (majority vote per pixel).
    """
    stacks: dict[str, list[np.ndarray]] = {}
    for panel, box, label in labeled:
        x, y, w, h = box
        mask = _white_mask(panel.crop((x, y, x + w, y + h)).resize((w * 2, h * 2), Image.LANCZOS))
        cells = split_cells(mask)
        if len(cells) != len(label):
            raise ValueError(f"zone labeled {label!r} produced {len(cells)} cells")
        for cell, digit in zip(cells, label):
            stacks.setdefault(digit, []).append(normalize(cell))
    return {d: (np.mean(stack, axis=0) >= 0.5) for d, stack in stacks.items()}


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--panel", type=Path, required=True, help="scoreboard panel crop image")
    args = p.parse_args()
    # Demo templates from the sample camera's two labeled fixture frames.
    here = Path(__file__).resolve().parent.parent
    fx = here / "tests" / "fixtures"
    cal = PINGPOD_SAMPLE_1080P
    missing = [n for n in ("scoreboard_panel_t5.png", "scoreboard_panel_t22.png") if not (fx / n).exists()]
    if missing:
        raise SystemExit(
            "The demo templates are built from two labeled panel crops that are withheld from the "
            f"public repo (tests/fixtures/{', tests/fixtures/'.join(missing)}). Without them this "
            "command cannot read a score. Use build_templates() with your own labeled crops.")
    t5 = Image.open(fx / "scoreboard_panel_t5.png")
    t22 = Image.open(fx / "scoreboard_panel_t22.png")
    templates = build_templates([
        (t5, cal.big_left, "18"), (t5, cal.big_right, "12"),
        (t22, cal.big_right, "13"),
    ])
    result = read_score_cells(Image.open(args.panel), cal, templates)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
