"""Real model-run fixtures: load, validate, and label saved model outputs.

A model-run fixture is the verbatim captured output of ONE model review of
ONE point clip, with full provenance and per-claim verification status.

Label discipline (same as the rest of the repo):
- The response text is MODEL OUTPUT - UNVERIFIED by default. It is what a
  model said about a clip, not coach truth and not an accuracy claim.
- Individual checkable claims get their own verification entries, each
  CONFIRMED-CORRECT / CONFIRMED-WRONG / NOT-VERIFIED, checked against
  locally extracted frames or other ground truth.
- Missing provenance is a hard error: a fixture that cannot say exactly
  where its clip and output came from is not loadable.
"""

from __future__ import annotations

import json
from pathlib import Path

PROVENANCE_CLASSES = {
    "pingpod_replay_saved_to_photos",   # PingPod property, personal use only
    "own_phone_recording",              # user's own recording, internal only
    "screen_recording",                 # unusable as footage
}

VERIFICATION_STATES = {"CONFIRMED-CORRECT", "CONFIRMED-WRONG", "NOT-VERIFIED"}

REQUIRED_TOP = ("id", "captured_at", "model_surface", "chat_url",
                "prompt_id", "clip", "response_text", "verification")
REQUIRED_CLIP = ("source_video", "provenance_class", "start_s", "end_s")
REQUIRED_CHECK = ("claim", "state", "checked_against")


class FixtureError(ValueError):
    """Raised when a model-run fixture fails provenance/label validation."""


def validate_run(run: dict) -> dict:
    missing = [k for k in REQUIRED_TOP if k not in run]
    if missing:
        raise FixtureError(f"missing required fields: {missing}")
    clip = run["clip"]
    missing = [k for k in REQUIRED_CLIP if k not in clip]
    if missing:
        raise FixtureError(f"clip missing required fields: {missing}")
    if clip["provenance_class"] not in PROVENANCE_CLASSES:
        raise FixtureError(f"unknown provenance_class: {clip['provenance_class']}")
    if not isinstance(run["response_text"], str) or not run["response_text"].strip():
        raise FixtureError("response_text must be the non-empty verbatim model output")
    ver = run["verification"]
    if not isinstance(ver, dict) or "checks" not in ver:
        raise FixtureError("verification.checks required (may be empty list)")
    for c in ver["checks"]:
        missing = [k for k in REQUIRED_CHECK if k not in c]
        if missing:
            raise FixtureError(f"verification check missing fields: {missing}")
        if c["state"] not in VERIFICATION_STATES:
            raise FixtureError(f"bad verification state: {c['state']}")
    return run


def load_run(path: str | Path) -> dict:
    with open(path, encoding="utf-8") as f:
        return validate_run(json.load(f))


def load_runs(directory: str | Path) -> list[dict]:
    runs = [load_run(p) for p in sorted(Path(directory).glob("*.json"))]
    if not runs:
        raise FixtureError(f"no fixtures in {directory}")
    return runs


def overall_label(run: dict) -> str:
    """The one-line trust label shown next to a run's output."""
    checks = run["verification"]["checks"]
    n_ok = sum(1 for c in checks if c["state"] == "CONFIRMED-CORRECT")
    n_bad = sum(1 for c in checks if c["state"] == "CONFIRMED-WRONG")
    # A claim that was checked and found wrong must show in the one-line
    # label; before 2026-11-28 it was only visible as a lower "verified" count.
    wrong = f" {n_bad} checked claim{'s' if n_bad != 1 else ''} CONFIRMED WRONG." if n_bad else ""
    return (f"MODEL OUTPUT - UNVERIFIED. {n_ok}/{len(checks)} checkable claims "
            f"verified against local frames.{wrong} Not coach truth; single point, no accuracy claim.")
