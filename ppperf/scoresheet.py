"""Blind coach scoring sheet: HTML renderer on top of evalharness.blind_sheet.

Local, self-contained HTML (no network). Two phases, in order:

- PHASE 1: the coach annotates the REFERENCE FOOTAGE for each point
  (what ended it, what each player should work on, whether the ending
  is determinable) BEFORE seeing any model output. This avoids
  anchoring the ground truth on the model's advice.
- PHASE 2: blinded model outputs are rated against that truth. The
  rater cannot see which cut or run produced an output
  (evalharness.blind_sheet anonymizes); the sealed mapping stays with
  the harness.

Missing ratings export as null, never autofilled positive or negative:
an unrated field is absent data, not a verdict.

Until the rights gates in docs/evaluation-design.md are grounded, this
renderer is exercised on SYNTHETIC data and every page says so.
"""

from __future__ import annotations

import html
import json
from typing import Sequence

CSS = """
body{font-family:system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#222}
.banner{background:#fff3e0;border:2px solid #ef6c00;border-radius:8px;padding:10px 14px;font-weight:600}
.card{border:1px solid #ccc;border-radius:8px;padding:14px;margin:14px 0}
.phase{background:#e3f2fd;border:1px solid #1565c0;border-radius:8px;padding:8px 14px;margin-top:24px}
.meta{color:#666;font-size:13px}
.claim{margin:6px 0;padding:6px;border-bottom:1px dashed #ddd}
label{margin-right:14px;font-size:14px}
textarea{width:100%;min-height:54px;margin-top:6px}
video{width:100%;border-radius:8px;background:#000}
.clipnone{border:2px dashed #bbb;border-radius:8px;padding:24px;text-align:center;color:#777}
button.export{background:#1565c0;color:#fff;border:0;border-radius:6px;padding:10px 18px;font-size:15px;cursor:pointer}
h2{margin-bottom:4px}
"""


def esc(s: str) -> str:
    return html.escape(s)


def render_sheet(
    rows: Sequence[dict[str, str]],
    title: str,
    synthetic: bool = True,
    clips: dict[str, str] | None = None,
) -> str:
    """Render blinded rows (from evalharness.blind_sheet) as a rating page.

    clips maps point_id -> reference footage URL/path shown in Phase 1.
    Points without a clip get an explicit placeholder, never silence.
    """
    clips = clips or {}
    point_ids = list(dict.fromkeys(r["point_id"] for r in rows))

    phase1 = []
    for pid in point_ids:
        clip_html = (
            f'<video controls preload="metadata" src="{esc(clips[pid])}"></video>'
            if pid in clips
            else '<div class="clipnone">reference clip not attached yet</div>'
        )
        phase1.append(f"""
<div class="card" data-point="{esc(pid)}">
<h3>Point {esc(pid)} - reference footage</h3>
{clip_html}
<p class="meta">Annotate BEFORE looking at any model output below.</p>
<label>Ending determinable from the footage?
<input type="radio" name="truth_det_{esc(pid)}" value="yes"> yes
<input type="radio" name="truth_det_{esc(pid)}" value="no"> no
<input type="radio" name="truth_det_{esc(pid)}" value="unsure"> unsure</label>
<textarea name="truth_{esc(pid)}" placeholder="What ended the point; what each player should work on; decisive moments"></textarea>
</div>""")

    cards = []
    for row in rows:
        claims = [c for c in row["text"].split("\n") if c and not c.startswith("advice:")]
        advice = next((c[7:] for c in row["text"].split("\n") if c.startswith("advice:")), "")
        claim_html = "".join(
            f"""<div class="claim">{esc(c)}<br>
<label><input type="radio" name="c_{row['blind_id']}_{i}" value="confirmed"> confirmed</label>
<label><input type="radio" name="c_{row['blind_id']}_{i}" value="rejected"> rejected</label>
<label><input type="radio" name="c_{row['blind_id']}_{i}" value="unsure"> unsure</label>
</div>"""
            for i, c in enumerate(claims)
        )
        cards.append(f"""
<div class="card" data-blind="{esc(row['blind_id'])}">
<h3>Output {esc(row['blind_id'])}</h3>
<p class="meta">point {esc(row['point_id'])} &middot; cut identity sealed</p>
<h4>1. Factual claims</h4>{claim_html}
<h4>2. Ending determinable from the footage?</h4>
<label><input type="radio" name="det_{row['blind_id']}" value="yes"> yes</label>
<label><input type="radio" name="det_{row['blind_id']}" value="no"> no</label>
<label><input type="radio" name="det_{row['blind_id']}" value="unsure"> unsure</label>
<h4>3. Advice rating</h4>
<p>{esc(advice)}</p>
<label><input type="radio" name="adv_{row['blind_id']}" value="right"> right</label>
<label><input type="radio" name="adv_{row['blind_id']}" value="defensible"> defensible</label>
<label><input type="radio" name="adv_{row['blind_id']}" value="wrong"> wrong</label>
</div>""")

    banner = (
        '<div class="banner">SYNTHETIC DEMO DATA - no real footage, no real model output. '
        "Renderer smoke test only.</div>"
        if synthetic
        else ""
    )
    rows_json = json.dumps([r["blind_id"] for r in rows])
    points_json = json.dumps(point_ids)
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style>
<title>{esc(title)}</title></head><body>
<h1>{esc(title)}</h1>
<p class="meta">Blind scoring sheet. Missing answers export as null - they are absent data, not verdicts.</p>
{banner}
<div class="phase"><b>PHASE 1 of 2 - annotate the reference footage first.</b>
Do not scroll to Phase 2 until every point above is labeled.</div>
{''.join(phase1)}
<div class="phase"><b>PHASE 2 of 2 - rate the anonymized model outputs.</b>
Do not try to identify cuts or runs.</div>
{''.join(cards)}
<button class="export" onclick="exportRatings()">Export ratings as JSON</button>
<script>
const BLINDS = {rows_json};
const POINTS = {points_json};
function exportRatings() {{
  const out = {{truth: {{}}, ratings: {{}}}};
  for (const p of POINTS) {{
    out.truth[p] = {{
      determinable: document.querySelector(`input[name="truth_det_${{p}}"]:checked`)?.value ?? null,
      labels: document.querySelector(`textarea[name="truth_${{p}}"]`).value || null,
    }};
  }}
  for (const b of BLINDS) {{
    const card = document.querySelector(`[data-blind="${{b}}"]`);
    const claims = [];
    card.querySelectorAll('.claim').forEach((c, i) => {{
      claims.push(document.querySelector(`input[name="c_${{b}}_${{i}}"]:checked`)?.value ?? null);
    }});
    out.ratings[b] = {{
      claims,
      determinable: document.querySelector(`input[name="det_${{b}}"]:checked`)?.value ?? null,
      advice: document.querySelector(`input[name="adv_${{b}}"]:checked`)?.value ?? null,
    }};
  }}
  const blob = new Blob([JSON.stringify(out, null, 2)], {{type: 'application/json'}});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ratings.json';
  a.click();
}}
</script>
</body></html>"""


def demo() -> str:
    """Synthetic smoke-test page: two blinded outputs, invented text, no clip."""
    from .evalharness import ModelOutput, blind_sheet

    outputs = [
        ModelOutput(
            "synthetic-point-1", "pipeline", "synthetic-run-a",
            ["00:01 the near player lunges left", "00:03 the far player swings"],
            True, "work on ready position",
        ),
        ModelOutput(
            "synthetic-point-1", "full-context", "synthetic-run-b",
            ["00:00 the near player serves", "00:04 the ball leaves the frame"],
            False, "cannot determine enough for advice",
        ),
    ]
    return render_sheet(blind_sheet(outputs, seed=0), "Coach scoring sheet (demo)", synthetic=True)
