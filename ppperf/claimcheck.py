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

# words whose truth depends on seeing the ball
BALL_DEPENDENT = (
    r"serv\w*", r"toss\w*", r"bounc\w*", r"land\w*", r"spin\w*", r"topspin",
    r"backspin", r"winner", r"(?:third|fourth|fifth)[- ]ball", r"push\w*",
    r"block\w*", r"loop\w*", r"flick\w*", r"return\w*", r"placement",
    r"in or out",
)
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
            hit = [mm.group(0) for w in BALL_DEPENDENT for mm in [re.search(r"\b" + w + r"\b", ln.lower())] if mm]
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
