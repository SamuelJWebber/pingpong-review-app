"""Evaluation harness for model-vs-coach comparison (docs/evaluation-design.md).

LOCAL ONLY: operates on labels and model outputs as data. It never
fetches footage, never touches the PingPod platform, and is developed
against synthetic fixtures until the rights gates in
docs/evaluation-design.md are grounded.

Design contracts enforced here:
- every metric is reported per class (point type) with an uncertainty
  interval (Wilson score interval, 95%);
- coach disagreement is its own class, never silently resolved;
- abstention errors are counted in both directions (hallucinated
  certainty vs useless hedging); zero errors is never promised;
- blind scoring: outputs are anonymized so the rater cannot see which
  cut produced them.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Sequence


# --- inputs -----------------------------------------------------------------


@dataclass
class CoachLabel:
    """One coach's labels for one point."""

    point_id: str
    coach_id: str
    determinable: bool  # can the ending be determined from the footage?
    ended_by: str  # free text: what ended the point
    advice_near: str  # the one thing the near player should work on
    point_class: str  # "quick" | "long" | ... assigned by the coach
    # One primary cause from the fixed taxonomy in docs/validation-plan.md
    # (CAUSE_TAXONOMY below). Optional so older label files still load, but
    # two coaches can only be compared fairly on this field: free text from
    # two people almost never matches word for word.
    cause: str | None = None


@dataclass
class ModelOutput:
    """One model run on one cut of one point."""

    point_id: str
    cut: str  # "pipeline" | "full-context"
    run_id: str
    claims: list[str]  # verifiable factual claims
    determined_ending: bool  # did the model commit to an ending?
    advice: str


@dataclass
class ClaimVerdict:
    run_id: str
    claim: str
    confirmed: bool  # coach confirms this claim


@dataclass
class AdviceVerdict:
    run_id: str
    rating: str  # "right" | "defensible" | "wrong"


# The fixed cause taxonomy from docs/validation-plan.md, ground truth step 2.
CAUSE_TAXONOMY = (
    "serve error",
    "receive error",
    "third-ball error",
    "rally unforced error",
    "forced by opponent placement",
    "forced by opponent spin",
    "outright winner",
    "not determinable",
)


# --- ground truth with disagreement as a class ------------------------------


@dataclass
class PointTruth:
    point_id: str
    point_class: str
    determinable: bool
    coach_agreement: bool  # False = its own reported class, never resolved
    # What agreement was judged on: "cause" (the fixed taxonomy) when every
    # label carries one, otherwise "free-text" (exact text after trimming and
    # lower-casing, which two real coaches will rarely satisfy).
    agreement_basis: str = "free-text"


def _norm(text: str) -> str:
    return " ".join(text.lower().split())


def reconcile(labels: Sequence[CoachLabel]) -> PointTruth:
    """Combine one point's coach labels, preserving disagreement.

    Agreement needs the same `determinable` answer and, when every label has
    a taxonomy `cause`, the same cause. Without causes it falls back to
    matching the free text, which is only useful for a single coach or for
    synthetic fixtures. Before 2026-11-28 free text was the only basis, so
    two coaches who meant the same thing in different words were counted as
    disagreeing and every such point dropped out of the abstention table.
    """
    if not labels:
        raise ValueError("no labels")
    ids = {l.point_id for l in labels}
    assert len(ids) == 1, "labels for more than one point"
    point_id = ids.pop()
    det = [l.determinable for l in labels]
    causes = [l.cause for l in labels]
    if all(c is not None for c in causes):
        unknown = [c for c in causes if c not in CAUSE_TAXONOMY]
        if unknown:
            raise ValueError(f"cause not in the taxonomy: {unknown[0]!r}")
        basis = "cause"
        same = len(set(causes)) == 1
    else:
        basis = "free-text"
        same = (
            len({_norm(l.ended_by) for l in labels}) == 1
            and len({_norm(l.advice_near) for l in labels}) == 1
        )
    return PointTruth(
        point_id=point_id,
        point_class=labels[0].point_class,
        determinable=det[0] if len(set(det)) == 1 else False,
        coach_agreement=len(set(det)) == 1 and same,
        agreement_basis=basis,
    )


# --- metrics with uncertainty ------------------------------------------------


def wilson_interval(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson score interval for a binomial proportion."""
    if n == 0:
        return (0.0, 1.0)
    p = k / n
    denom = 1 + z * z / n
    center = (p + z * z / (2 * n)) / denom
    margin = (z / denom) * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (max(0.0, center - margin), min(1.0, center + margin))


def factual_accuracy(
    verdicts: Sequence[ClaimVerdict], outputs: Sequence[ModelOutput]
) -> dict[str, Any]:
    """Per-cut confirmed-claim rate with Wilson intervals."""
    cut_of = {o.run_id: o.cut for o in outputs}
    per_cut: dict[str, list[bool]] = {}
    for v in verdicts:
        per_cut.setdefault(cut_of[v.run_id], []).append(v.confirmed)
    return {
        cut: {
            "claims": len(vs),
            "confirmed": sum(vs),
            "rate": round(sum(vs) / len(vs), 3),
            "wilson95": [round(x, 3) for x in wilson_interval(sum(vs), len(vs))],
        }
        for cut, vs in per_cut.items()
    }


def abstention_contingency(
    outputs: Sequence[ModelOutput], truths: Sequence[PointTruth]
) -> dict[str, int]:
    """Both abstention error directions, counted, never smoothed over.

    hallucinated_certainty: truth indeterminate, model committed.
    useless_hedging: truth determinable, model abstained.
    """
    truth_of = {t.point_id: t for t in truths if t.coach_agreement}
    table = {"hallucinated_certainty": 0, "useless_hedging": 0, "correct_commit": 0, "correct_abstain": 0}
    for o in outputs:
        t = truth_of.get(o.point_id)
        if t is None:
            continue  # coach-disagreed points are excluded, reported separately
        if t.determinable and o.determined_ending:
            table["correct_commit"] += 1
        elif t.determinable and not o.determined_ending:
            table["useless_hedging"] += 1
        elif not t.determinable and o.determined_ending:
            table["hallucinated_certainty"] += 1
        else:
            table["correct_abstain"] += 1
    return table


def _rate(k: int, n: int) -> dict[str, Any]:
    return {
        "n": n,
        "k": k,
        "rate": round(k / n, 3) if n else None,
        "wilson95": [round(x, 3) for x in wilson_interval(k, n)],
    }


def abstention_rates(
    outputs: Sequence[ModelOutput], truths: Sequence[PointTruth]
) -> dict[str, Any]:
    """The abstention table as rates per point class and cut, with intervals.

    The module contract is "every metric per class with an uncertainty
    interval"; abstention_contingency() alone returns pooled raw counts.
    For each "class|cut" this reports, among points whose ending the coaches
    agree is determinable, how often the model committed, and among points
    they agree are NOT determinable, how often it abstained. Points the
    coaches disagree on are counted under "coach_disagreement" and excluded
    from both rates.
    """
    truth_of = {t.point_id: t for t in truths}
    acc: dict[str, dict[str, int]] = {}
    disagreed = 0
    for o in outputs:
        t = truth_of.get(o.point_id)
        if t is None:
            continue
        if not t.coach_agreement:
            disagreed += 1
            continue
        a = acc.setdefault(f"{t.point_class}|{o.cut}", {"det_n": 0, "det_commit": 0, "ind_n": 0, "ind_abstain": 0})
        if t.determinable:
            a["det_n"] += 1
            a["det_commit"] += int(o.determined_ending)
        else:
            a["ind_n"] += 1
            a["ind_abstain"] += int(not o.determined_ending)
    out: dict[str, Any] = {
        key: {
            "commits_when_determinable": _rate(a["det_commit"], a["det_n"]),
            "abstains_when_not_determinable": _rate(a["ind_abstain"], a["ind_n"]),
        }
        for key, a in sorted(acc.items())
    }
    out["coach_disagreement"] = disagreed
    return out


def factual_accuracy_by_class(
    verdicts: Sequence[ClaimVerdict],
    outputs: Sequence[ModelOutput],
    truths: Sequence[PointTruth],
) -> dict[str, Any]:
    """Confirmed-claim rate per "class|cut" with Wilson intervals."""
    out_of = {o.run_id: o for o in outputs}
    cls_of = {t.point_id: t.point_class for t in truths}
    per: dict[str, list[bool]] = {}
    for v in verdicts:
        o = out_of[v.run_id]
        per.setdefault(f"{cls_of[o.point_id]}|{o.cut}", []).append(v.confirmed)
    return {k: _rate(sum(vs), len(vs)) for k, vs in sorted(per.items())}


def advice_appropriateness(
    verdicts: Sequence[AdviceVerdict],
    outputs: Sequence[ModelOutput],
    truths: Sequence[PointTruth],
) -> dict[str, Any]:
    """Right-or-defensible share per point class with Wilson intervals."""
    cut_of = {o.run_id: o.cut for o in outputs}
    cls_of = {t.point_id: t.point_class for t in truths}
    out_of = {o.run_id: o for o in outputs}
    per: dict[str, list[bool]] = {}
    for v in verdicts:
        o = out_of[v.run_id]
        key = f"{cls_of[o.point_id]}|{cut_of[o.run_id]}"
        per.setdefault(key, []).append(v.rating in ("right", "defensible"))
    return {
        k: {
            "n": len(vs),
            "ok": sum(vs),
            "share": round(sum(vs) / len(vs), 3),
            "wilson95": [round(x, 3) for x in wilson_interval(sum(vs), len(vs))],
        }
        for k, vs in per.items()
    }


# --- blind scoring sheet -----------------------------------------------------


def blind_sheet(outputs: Sequence[ModelOutput], seed: int = 0) -> list[dict[str, str]]:
    """Anonymize model outputs for blind coach rating.

    The rater sees an opaque label and the text; cut and run identity
    stay in a sealed mapping the harness keeps (returned separately in
    real use; here the mapping is deterministic and documented).
    """
    import hashlib

    rows = []
    for o in outputs:
        blind_id = hashlib.sha256(f"{seed}:{o.run_id}".encode()).hexdigest()[:8]
        rows.append({
            "blind_id": blind_id,
            "point_id": o.point_id,
            "text": "\n".join(o.claims) + f"\nadvice: {o.advice}",
        })
    rows.sort(key=lambda r: r["blind_id"])
    return rows
