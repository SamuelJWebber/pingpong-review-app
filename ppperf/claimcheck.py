"""Structure check for neutral-v2 responses. NOT a vision check.

It reads a pasted response as text and flags lines whose FORM breaks the
v2 contract: a ball-dependent event tagged [SEEN], a start-of-clip serve
with no boundary answer, coaching with no time range, and missing
required sections. It cannot tell whether any claim is true. A response
can pass every check here and still be wrong about the footage; only
frame review (docs/ gemini-app-p3 audit style) or a coach can say that.
"""
from __future__ import annotations

import re

# Words whose truth depends on seeing the ball or on naming a stroke. The v2
# prompt asks for these to be tagged [INFERRED]. Extended 2026-11-28: the first
# list had no stroke names or outcomes, so "[SEEN] hits a forehand smash that
# wins the rally" passed, while "lands on his left foot" and "pushes off his
# back foot" (body movement) were flagged. app/review.js mirrors both tuples;
# jstests/review.test.js fails if they drift apart.
BALL_DEPENDENT = (
    r"serv\w*", r"toss\w*", r"bounc\w*", r"land\w*", r"spin\w*", r"topspin",
    r"backspin", r"winner", r"(?:third|fourth|fifth)[- ]ball", r"push\w*",
    r"block\w*", r"loop\w*", r"flick\w*", r"return\w*", r"placement",
    r"in or out",
    r"smash\w*", r"forehand\w*", r"backhand\w*", r"chop\w*", r"lob\w*",
    r"rall(?:y|ies)", r"hits?", r"hitting", r"miss(?:es|ed|ing)?", r"wins?",
    r"won", r"into the net", r"contact\w*",
)
# Body-movement phrases that reuse a ball word. They are blanked out of a
# line before BALL_DEPENDENT is applied.
BODY_PHRASES = (
    r"return(?:s|ed|ing)? to",
    r"land(?:s|ed|ing)? on (?:his|her|their|the) (?:\w+ )?(?:foot|feet|toes|heel|leg)",
    r"push(?:es|ed|ing)? off",
    r"block(?:s|ed|ing)? the (?:view|camera)",
)


def ball_words(line: str) -> list[str]:
    """Ball-dependent words in a line, after removing body-movement phrases."""
    low = line.lower()
    for ph in BODY_PHRASES:
        low = re.sub(r"\b" + ph + r"\b", " ", low)
    return [mm.group(0) for w in BALL_DEPENDENT for mm in [re.search(r"\b" + w + r"\b", low)] if mm]


_TAG = re.compile(r"\[(SEEN|INFERRED)\]")
_TIME = re.compile(r"\d+(?:\.\d+)?\s*(?:s|sec|-|–|to)\b|\d+:\d+(?:\.\d+)?")


def check_response(text: str) -> list[str]:
    """Return a list of flags (empty list = no structural problem found)."""
    flags: list[str] = []
    low = text.lower()
    if not re.search(r"boundar", low):
        flags.append("missing clip-boundary answer")
    if "not determinable" not in low and not re.search(r"how it ended|ended", low):
        flags.append("missing point-outcome answer")
    if "coaching" not in low:
        flags.append("missing coaching answer")
    for ln in text.splitlines():
        m = _TAG.search(ln)
        if m and m.group(1) == "SEEN":
            hit = ball_words(ln)
            if hit:
                flags.append(f"ball-dependent event tagged SEEN ({hit[0]}): {ln.strip()[:80]}")
        elif not m and ln.strip() and re.match(r"\s*(?:\d+:\d+(?:\.\d+)?|\d+(?:\.\d+)?)\s*[-–]", ln):
            flags.append(f"moment line without tag: {ln.strip()[:80]}")
    in_coach = False
    for ln in text.splitlines():
        l = ln.lower()
        if re.match(r"\s*(4\)|4\.(?!\d)|coaching)", l) or l.strip().startswith("coaching"):
            in_coach = True
            rest = ln.split(":", 1)[1] if ":" in ln else ""
            if rest.strip() and "no coaching supported" not in rest.lower() and not _TIME.search(rest):
                flags.append(f"coaching without time range: {ln.strip()[:80]}")
            continue
        if in_coach and ln.strip():
            if "no coaching supported" in l:
                continue
            if re.search(r"near|far|player", l) and not _TIME.search(ln):
                flags.append(f"coaching without time range: {ln.strip()[:80]}")
    return flags
