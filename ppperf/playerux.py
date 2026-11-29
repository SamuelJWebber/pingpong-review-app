"""Player-facing UX flow demo: one page, synthetic inputs, labeled mocks.

The flow the user described (2026-11-25): upload a replay -> pick your side
-> jump between points -> read the point feedback -> get a practice
plan. Every data element on the page is MOCKED placeholder content and
is visibly labeled as such; the only real thing demonstrated is the
FLOW. Synthetic inputs only - no footage, no model output, no network.

Label system (same discipline as the report prototype):
- MOCKED: fixed placeholder standing in for future model/pipeline output.
- TEMPLATE: generic layout/copy that will look like this for any input.
"""

from __future__ import annotations

import html

CSS = """
body{font-family:system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#222;background:#fafafa}
.banner{background:#fff3e0;border:2px solid #ef6c00;border-radius:8px;padding:10px 14px;font-weight:600;margin-bottom:16px}
.step{color:#888;font-size:12px;letter-spacing:1px;text-transform:uppercase;margin:18px 0 4px}
.card{border:1px solid #ddd;border-radius:10px;padding:14px;background:#fff}
.tag{font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px;color:#fff}
.tag.m{background:#9e9e9e}
.meta{color:#666;font-size:13px}
.drop{border:2px dashed #bbb;border-radius:10px;padding:28px;text-align:center;color:#777}
.sel button{margin-right:8px;padding:6px 14px;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer}
.sel button.on{background:#1565c0;color:#fff;border-color:#1565c0}
.pts{display:flex;gap:8px;margin:8px 0}
.pts button{padding:6px 12px;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer}
.pts button.on{background:#2e7d32;color:#fff;border-color:#2e7d32}
.clip{border:2px dashed #bbb;border-radius:8px;padding:36px;text-align:center;color:#777;background:#f5f5f5}
.fb{border-left:4px solid #9e9e9e;padding-left:10px;margin-top:10px}
"""


def esc(s: str) -> str:
    return html.escape(s)


# MOCKED placeholder data - fixed strings, NOT derived from any footage.
MOCK_POINTS = [
    {"n": 1, "score": "18-13", "fb": "MOCKED feedback for point 1: a model review of this point's clip would render here."},
    {"n": 2, "score": "18-14", "fb": "MOCKED feedback for point 2: a model review of this point's clip would render here."},
    {"n": 3, "score": "19-14", "fb": "MOCKED feedback for point 3: a model review of this point's clip would render here."},
]
MOCK_PLAN = (
    "MOCKED practice plan: an aggregated plan across the match's points "
    "would render here, built only after real per-point feedback exists."
)


def render_demo(title: str = "Replay review (flow demo)") -> str:
    points_js = "[" + ",".join(
        "{n:%d,score:%s,fb:%s}" % (p["n"], _js(p["score"]), _js(p["fb"]))
        for p in MOCK_POINTS
    ) + "]"
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style>
<title>{esc(title)}</title></head><body>
<h1>{esc(title)}</h1>
<div class="banner">SYNTHETIC FLOW DEMO - mocked outputs, no footage, no model. Every grey MOCKED box is a placeholder.</div>

<div class="step">Step 1 - upload</div>
<div class="card"><span class="tag m">MOCKED</span>
<div class="drop">Replay upload goes here (link or file). Disabled in this demo.</div></div>

<div class="step">Step 2 - who are you?</div>
<div class="card sel"><span class="meta">You are:</span>
<button id="bl" class="on" onclick="pick('left')">near player (left)</button>
<button id="br" onclick="pick('right')">far player (right)</button>
<p class="meta">Scores and feedback relabel for your side.</p></div>

<div class="step">Step 3 - your points</div>
<div class="card">
<div class="pts" id="pts"></div>
<div class="clip"><span class="tag m">MOCKED</span> point clip player</div>
<div class="fb"><span class="tag m">MOCKED</span> <span id="fb"></span></div>
</div>

<div class="step">Step 4 - practice plan</div>
<div class="card"><span class="tag m">MOCKED</span> <span id="plan"></span></div>

<script>
const POINTS = {points_js};
const PLAN = {_js(MOCK_PLAN)};
let side = 'left', cur = 0;
function pick(s) {{
  side = s;
  document.getElementById('bl').className = s==='left'?'on':'';
  document.getElementById('br').className = s==='right'?'on':'';
  render();
}}
function sel(i) {{ cur = i; render(); }}
function render() {{
  const pts = document.getElementById('pts');
  pts.innerHTML = '';
  POINTS.forEach((p, i) => {{
    const b = document.createElement('button');
    const sc = p.score.split('-');
    const mine = side==='left' ? sc[0] : sc[1], theirs = side==='left' ? sc[1] : sc[0];
    b.textContent = 'Point ' + p.n + ' (' + mine + '-' + theirs + ')';
    b.className = i===cur ? 'on' : '';
    b.onclick = () => sel(i);
    pts.appendChild(b);
  }});
  document.getElementById('fb').textContent = POINTS[cur].fb + ' Viewing as: ' + (side==='left'?'near player':'far player') + '.';
  document.getElementById('plan').textContent = PLAN;
}}
render();
</script>
</body></html>"""


def _js(s: str) -> str:
    import json
    # Escape </ so embedded text cannot close the <script> element.
    return json.dumps(s).replace("</", "<\\/")


# --------------------------------------------------------------------------
# Real-fixture review rendering: saved model outputs with provenance labels.
# --------------------------------------------------------------------------

from ppperf.modelruns import overall_label

CSS_RUN = """
body{font-family:system-ui,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#222;background:#fafafa}
.banner{background:#e8f5e9;border:2px solid #2e7d32;border-radius:8px;padding:10px 14px;font-weight:600;margin-bottom:6px}
.warn{background:#fff3e0;border:2px solid #ef6c00;border-radius:8px;padding:10px 14px;font-weight:600;margin-bottom:16px}
.step{color:#888;font-size:12px;letter-spacing:1px;text-transform:uppercase;margin:18px 0 4px}
.card{border:1px solid #ddd;border-radius:10px;padding:14px;background:#fff;margin-bottom:10px}
.tag{font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px;color:#fff;display:inline-block;max-width:100%}
.tag.u{background:#ef6c00}
.tag.ok{background:#2e7d32}
.tag.bad{background:#c62828}
.tag.nv{background:#9e9e9e}
.meta{color:#666;font-size:13px}
pre{white-space:pre-wrap;background:#f7f7f7;border:1px solid #e0e0e0;border-radius:8px;padding:12px;font-size:13.5px;line-height:1.45}
.sel button{margin-right:8px;padding:6px 14px;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer}
.sel button.on{background:#1565c0;color:#fff;border-color:#1565c0}
.pts{display:flex;gap:8px;margin:8px 0;flex-wrap:wrap}
.pts button{padding:6px 12px;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer}
.pts button.on{background:#2e7d32;color:#fff;border-color:#2e7d32}
.check{border-left:4px solid #9e9e9e;padding-left:10px;margin-top:8px;font-size:13.5px}
.duo{display:flex;gap:14px;align-items:flex-start}
.duo .vcol{flex:1 1 58%;min-width:0}
.duo .scol{flex:1 1 42%;min-width:0}
.duo video{width:100%;border-radius:8px;background:#000}
.marks{margin-top:8px}
.marks button{margin:0 6px 6px 0;padding:4px 10px;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer;font-size:12.5px}
@media (max-width:700px){.duo{flex-direction:column}}
"""


def _check_tag(state: str) -> str:
    return {"CONFIRMED-CORRECT": "ok", "CONFIRMED-WRONG": "bad"}.get(state, "nv")


def render_run_review(runs: list, title: str = "Point review (real model outputs)",
                      clip_dir: str | None = None,
                      workflow_href: str | None = None) -> str:
    """Render the player-review page over REAL saved model-run fixtures.

    Every run is rendered with its provenance and UNVERIFIED label. The page
    never upgrades model output to coach truth; per-claim verification states
    are shown next to each check. Layout: the point clip beside a concise
    MODEL-DERIVED summary card (top correction + practice priority, with the
    response's own timestamps), the full verbatim response and provenance
    behind expandable sections.

    clip_dir: if given, point clips are embedded as <video> from
    f"{clip_dir}/{clip['local_file']}" for runs whose clip has local_file.
    """
    runs_js = "[" + ",".join(
        "{id:%s,label:%s,resp:%s,prov:%s,checks:%s,video:%s,summ:%s,markers:%s}" % (
            _js(r["id"]),
            _js(overall_label(r)),
            _js(r["response_text"]),
            _js(_provenance_text(r)),
            json_dumps(r["verification"]["checks"]),
            (_js(clip_dir.rstrip("/") + "/" + r["clip"]["local_file"])
             if clip_dir and r["clip"].get("local_file") else "null"),
            json_dumps(r.get("analyst_summary")),
            json_dumps(r.get("markers") or []),
        )
        for r in runs
    ) + "]"
    wf_link = (f'<p><a href="{esc(workflow_href)}">All clips and analysis status (queued / analyzing / failed / completed) &rarr;</a></p>' if workflow_href else "")
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS_RUN}</style>
<title>{esc(title)}</title></head><body>
<h1>{esc(title)}</h1>
<div class="banner">REAL SAVED MODEL OUTPUTS - each point's full response (Step 4) is the verbatim output of a real model run on a real clip. The summary card in Step 3 is a MODEL-DERIVED condensation of that response, not the model's words.</div>
{wf_link}<div class="warn">Model output is UNVERIFIED and is not coach truth. One point per run: no accuracy rate is claimed. Provenance and per-claim checks are shown with each point.</div>

<div class="step">Step 1 - who are you?</div>
<div class="card sel"><span class="meta">You are:</span>
<button id="bn" class="on" onclick="pick('near')">near player</button>
<button id="bf" onclick="pick('far')">far player</button>
<p class="meta">Which player is you is not verified from footage; labels stay near/far.</p></div>

<div class="step">Step 2 - your points</div>
<div class="card">
<div class="pts" id="pts"></div>
<p class="meta" id="prov"></p>
</div>

<div class="step">Step 3 - point clip + coaching readout</div>
<div class="card">
<div class="duo">
<div class="vcol"><div id="vidwrap"></div><div class="marks" id="marks"></div></div>
<div class="scol" id="summwrap"></div>
</div>
</div>

<div class="step">Step 4 - full model response + provenance (expandable)</div>
<div class="card">
<p><span class="tag u" id="lbl"></span></p>
<details><summary>Full verbatim model response</summary><pre id="resp"></pre></details>
<details><summary>Per-claim verification</summary><div id="checks"></div></details>
</div>

<script>
const RUNS = {runs_js};
let side = 'near', cur = 0;
function pick(s) {{
  side = s;
  document.getElementById('bn').className = s==='near'?'on':'';
  document.getElementById('bf').className = s==='far'?'on':'';
  render();
}}
function sel(i) {{ cur = i; render(); }}
// Fixture text (claims, summaries derived from model output) is data, never markup.
function esc(s) {{ const d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }}
function tag(state) {{
  const cls = state==='CONFIRMED-CORRECT' ? 'ok' : (state==='CONFIRMED-WRONG' ? 'bad' : 'nv');
  return '<span class="tag ' + cls + '">' + esc(state) + '</span>';
}}
function render() {{
  const pts = document.getElementById('pts');
  pts.innerHTML = '';
  RUNS.forEach((r, i) => {{
    const b = document.createElement('button');
    b.textContent = 'Point ' + (i+1);
    b.className = i===cur ? 'on' : '';
    b.onclick = () => sel(i);
    pts.appendChild(b);
  }});
  const r = RUNS[cur];
  document.getElementById('prov').textContent = r.prov + ' | Viewing as: ' + side + ' player.';
  document.getElementById('lbl').textContent = r.label;
  const vw = document.getElementById('vidwrap');
  vw.innerHTML = '';
  const mk = document.getElementById('marks');
  mk.innerHTML = '';
  if (r.video) {{
    const v = document.createElement('video');
    v.id = 'ptv'; v.controls = true; v.preload = 'auto'; v.src = r.video;
    vw.appendChild(v);
    if (r.markers && r.markers.length) {{
      const lab = document.createElement('span');
      lab.className = 'meta';
      lab.textContent = 'Jump to (model timestamps): ';
      mk.appendChild(lab);
      r.markers.forEach(m => {{
        const b = document.createElement('button');
        b.textContent = m.label;
        b.onclick = () => {{ v.currentTime = m.t; v.pause(); }};
        mk.appendChild(b);
      }});
    }}
  }} else {{
    vw.innerHTML = '<p class="meta">Clip not embedded (no local file reference).</p>';
  }}
  const sw = document.getElementById('summwrap');
  sw.innerHTML = '';
  if (r.summ) {{
    const pp = r.summ[side];
    const d = document.createElement('div');
    d.className = 'check';
    if (pp) {{
      d.innerHTML = '<span class="tag u">MODEL-DERIVED SUMMARY - UNVERIFIED</span> '
        + '<b>' + (side==='near' ? 'Near' : 'Far') + ' player</b><br>'
        + '<b>Top correction:</b> ' + esc(pp.top_correction)
        + ' <span class="meta">(' + esc(pp.evidence) + ')</span><br>'
        + '<b>Practice priority:</b> ' + esc(pp.practice_priority);
    }} else {{
      d.innerHTML = '<span class="tag nv">ABSTENTION</span> '
        + '<b>' + (side==='near' ? 'Near' : 'Far') + ' player</b><br>'
        + '<span class="meta">Not determinable from this clip: '
        + esc(r.summ.abstention_reason || 'the model said the footage does not show enough for this player.') + '</span>';
    }}
    sw.appendChild(d);
  }} else {{
    sw.innerHTML = '<p class="meta">No concise summary recorded for this run; read the full response below.</p>';
  }}
  document.getElementById('resp').textContent = r.resp;
  const ck = document.getElementById('checks');
  ck.innerHTML = '';
  r.checks.forEach(c => {{
    const d = document.createElement('div');
    d.className = 'check';
    d.innerHTML = tag(c.state) + ' ' + esc(c.claim) + ' <span class="meta">(checked against: ' + esc(c.checked_against) + ')</span>';
    ck.appendChild(d);
  }});
}}
render();
</script>
</body></html>"""


def _provenance_text(run: dict) -> str:
    c = run["clip"]
    return (f"clip: {c['source_video']} {c['start_s']}-{c['end_s']}s "
            f"({c['provenance_class']}) | model: {run['model_surface']} | "
            f"prompt: {run['prompt_id']} | chat: {run['chat_url']} | "
            f"captured: {run['captured_at']}")


def json_dumps(obj) -> str:
    import json
    # Escape </ so verbatim model text cannot close the <script> element.
    return json.dumps(obj).replace("</", "<\\/")
