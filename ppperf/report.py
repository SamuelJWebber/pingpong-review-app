"""HTML match-review prototype with strict ACTUAL / TEMPLATE / MOCKED labels.

The product wireflow the user described, as a compact static report generated
from the real pipeline. Every element is labeled:

- ACTUAL: measured by the pipeline on this video (point events, winner
  side, clip boundaries, activity). Measured facts only.
- TEMPLATE: fixed generic review checklist text. Useful framing, but
  written by us, not derived from this footage.
- MOCKED: fixed placeholder showing where a validated model/coaching
  layer would render. Never derived from the footage.
- ASSISTANT REVIEW (optional): a qualitative read of the frames by the
  assistant. Labeled unvalidated; it is not coach ground truth.

This is a UI/schema prototype. It does not claim coaching works.
"""

from __future__ import annotations

import argparse
import html
import shutil
from pathlib import Path

from .diagnose import match_report

CSS = """
body{font-family:-apple-system,sans-serif;margin:16px auto;max-width:760px;background:#f6f6f6;color:#222}
h1{font-size:18px;margin:8px 0}h2{font-size:14px;margin:14px 0 6px}
.card{background:#fff;border-radius:8px;padding:10px 12px;margin:8px 0;box-shadow:0 1px 3px #0002}
.actual{border-left:5px solid #2e7d32}
.template{border-left:5px solid #1565c0}
.mocked{border-left:5px solid #9e9e9e;background:repeating-linear-gradient(45deg,#fff,#fff 10px,#f3f3f3 10px,#f3f3f3 20px)}
.review{border-left:5px solid #e65100}
.tag{font-size:10px;font-weight:700;padding:2px 7px;border-radius:8px;color:#fff;vertical-align:middle}
.tag.a{background:#2e7d32}.tag.t{background:#1565c0}.tag.m{background:#9e9e9e}.tag.r{background:#e65100}
.meta{color:#666;font-size:12px}
ul{margin:4px 0;padding-left:20px}li{margin:2px 0}
.scope{background:#fff8e1;border:1px solid #f0c36d;border-radius:8px;padding:8px 10px;font-size:12px}
video{width:100%;border-radius:8px;background:#000}
.sel button{margin-right:6px;padding:4px 10px;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer}
.sel button.on{background:#1565c0;color:#fff;border-color:#1565c0}
.nav a{margin-right:8px;font-size:13px}
"""

MOCK_CAUSE = "MOCKED PLACEHOLDER - a validated model would render the most likely cause here. Fixed template text, NOT derived from the footage."
MOCK_DRILL = "MOCKED PLACEHOLDER - a personalized drill recommendation would render here. Fixed template text."
MOCK_PLAN = "MOCKED PLACEHOLDER - an aggregated practice plan would render here. Fixed template text."


def esc(s: str) -> str:
    return html.escape(s)


def render(report: dict, title: str, clip_name: str | None = None, assistant_review: str | None = None) -> str:
    nav = "".join(f'<a href="#p{d["index"]}">Point {d["index"]}</a>' for d in report["diagnoses"])
    cards = []
    for d in report["diagnoses"]:
        facts = "".join(f"<li>{esc(o)}</li>" for o in d["observable"])
        prompts = "".join(f"<li>{esc(p)}</li>" for p in d["review_prompts"])
        clip_html = f'<video controls preload="metadata" src="{esc(clip_name)}"></video>' if clip_name else ""
        cards.append(f"""
<div class="card actual" id="p{d['index']}">
  <span class="tag a">ACTUAL</span>
  <b>Point {d['index']}</b> <span class="meta">clip {d['clip_start']}s - {d['clip_end']}s &middot;
  winner: <span class="who" data-left="you (left)" data-right="you (right)">{esc(d['winner_side'])}</span> &middot;
  confidence: {esc(d['confidence'])}</span>
  {clip_html}
  <ul>{facts}</ul>
</div>
<div class="card template">
  <span class="tag t">TEMPLATE</span>
  <b>Review checklist</b> <span class="meta">generic, not from this footage</span>
  <ul>{prompts}</ul>
</div>
<div class="card mocked">
  <span class="tag m">MOCKED</span>
  <b>Why the point ended</b>
  <p class="meta">{MOCK_CAUSE}</p>
  <b>What to practice</b>
  <p class="meta">{MOCK_DRILL}</p>
</div>""")
    review_html = ""
    if assistant_review:
        review_html = f"""
<h2>Assistant review <span class="tag r">UNVALIDATED</span></h2>
<div class="card review"><span class="tag r">ASSISTANT REVIEW</span>
<p class="meta">Qualitative read of the frames by the assistant. Not coach
ground truth; not accuracy-validated.</p><p>{esc(assistant_review)}</p></div>"""
    queue = "".join(
        f"<li>Point {i}: watch the candidate clip and tag what actually ended it</li>"
        for i in report["review_queue"])
    one_sided = report.get("one_sided_note")
    one_sided_html = (f'<div class="scope"><b>Incomplete point list:</b> {esc(one_sided)}</div>'
                      if one_sided else "")
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style>
<title>{esc(title)}</title></head><body>
<h1>{esc(title)}</h1>
<p class="meta">points detected: {report['points_detected']}</p>
{one_sided_html}
<div class="scope"><b>Scope:</b> {esc(report['scope_note'])}<br>
<span class="tag a">ACTUAL</span> measured from this video &middot;
<span class="tag t">TEMPLATE</span> generic checklist, not from footage &middot;
<span class="tag m">MOCKED</span> placeholder, not from footage</div>
<div class="card sel"><span class="meta">You are:</span>
<button id="bl" onclick="pick('left')">left player</button>
<button id="br" onclick="pick('right')">right player</button></div>
<div class="card nav"><span class="meta">Jump to:</span> {nav}</div>
<h2>Review queue <span class="tag a">ACTUAL</span></h2>
<div class="card actual"><ul>{queue}</ul></div>
{''.join(cards)}
{review_html}
<h2>Practice plan <span class="tag m">MOCKED</span></h2>
<div class="card mocked"><p class="meta">{MOCK_PLAN}</p></div>
<script>
function pick(side){{
  document.querySelectorAll('.who').forEach(e=>{{
    e.textContent = (e.textContent===side) ? e.dataset[side] : 'opponent';
  }});
  document.getElementById('bl').className = side==='left'?'on':'';
  document.getElementById('br').className = side==='right'?'on':'';
}}
</script>
</body></html>"""


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--video", type=Path, required=True)
    p.add_argument("--player-side", default="left", choices=["left", "right"])
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--title", default=None, help="display title (no internal paths)")
    p.add_argument("--clip", type=Path, default=None, help="point clip to embed; copied next to --out")
    p.add_argument("--assistant-review", default=None, help="qualitative review text, labeled unvalidated")
    args = p.parse_args()
    clip_name = None
    if args.clip:
        clip_name = args.clip.name
        dest = args.out.parent / clip_name
        if args.clip.resolve() != dest.resolve():
            shutil.copy(args.clip, dest)
    title = args.title or args.video.stem
    args.out.write_text(render(match_report(args.video, args.player_side), title, clip_name, args.assistant_review))
    print(args.out)


if __name__ == "__main__":
    main()
