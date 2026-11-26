"""Review workflow state: clip <-> attempt <-> run binding.

A clip is a local point clip. An attempt is one try to get a model review of
that clip. Only a COMPLETED attempt may show a review, and only the run whose
recorded clip (source_video, start_s, end_s) matches the attempt's clip. A
queued, analyzing or failed attempt never shows any review, never borrows an
earlier fixture, and keeps the clip selected and playable.
"""

from __future__ import annotations

import html
import json

from ppperf.modelruns import FixtureError, overall_label, validate_run

STATES = ("queued", "analyzing", "failed", "completed")
CLIP_KEYS = ("id", "local_file", "source_video", "start_s", "end_s")


PASTED_LABEL = ("USER-PASTED, UNVERIFIED SOURCE. The 80-char and provider-error filters "
                "are input hygiene only; they do not show this text came from a real "
                "model response.")


class WorkflowError(ValueError):
    pass


def clip_key(c: dict):
    return (c["source_video"], float(c["start_s"]), float(c["end_s"]))


def validate_workflow(clips: list, attempts: list, runs: list) -> None:
    ids = set()
    for c in clips:
        miss = [k for k in CLIP_KEYS if k not in c]
        if miss:
            raise WorkflowError(f"clip missing {miss}")
        if c["id"] in ids:
            raise WorkflowError(f"duplicate clip id {c['id']}")
        ids.add(c["id"])
    by_run = {}
    for r in runs:
        validate_run(r)
        by_run[r["id"]] = r
    by_clip = {c["id"]: c for c in clips}
    for a in attempts:
        if a.get("clip_id") not in by_clip:
            raise WorkflowError(f"attempt for unknown clip {a.get('clip_id')}")
        if a.get("state") not in STATES:
            raise WorkflowError(f"bad state {a.get('state')}")
        if a["state"] == "failed" and not a.get("error"):
            raise WorkflowError("failed attempt needs a visible error text")
        if a["state"] == "completed":
            r = by_run.get(a.get("run_id"))
            if r is None:
                raise WorkflowError("completed attempt needs an existing run_id")
            if clip_key(r["clip"]) != clip_key(by_clip[a["clip_id"]]):
                raise WorkflowError(
                    f"run {r['id']} belongs to a different clip than {a['clip_id']}")
        elif a.get("run_id"):
            raise WorkflowError(f"{a['state']} attempt must not carry a run_id")


def latest_attempt(clip_id: str, attempts: list):
    mine = [a for a in attempts if a["clip_id"] == clip_id]
    return mine[-1] if mine else None


def view_state(clip: dict, attempts: list, runs: list) -> dict:
    """What the page may show for this clip. Pure function; no fallbacks."""
    a = latest_attempt(clip["id"], attempts)
    if a is None:
        return {"state": "no_attempt", "run": None, "error": None}
    run = None
    if a["state"] == "completed":
        run = next(r for r in runs if r["id"] == a["run_id"])
    return {"state": a["state"], "run": run, "error": a.get("error"),
            "note": a.get("note")}


def import_response(clip: dict, response_text: str, chat_url: str,
                    captured_at: str, model_surface: str, prompt_id: str,
                    provenance_class: str, run_id: str) -> dict:
    """Manual route: a response a human pasted from a real chat. Becomes a run
    with NO verified claims: everything starts UNVERIFIED."""
    if not response_text or len(response_text.strip()) < 80:
        raise FixtureError("response too short to be a review (min 80 chars)")
    low = response_text.lower()
    if "encountering an error" in low or "something went wrong" in low:
        raise FixtureError("text is a provider error message, not a review")
    run = {
        "id": run_id, "captured_at": captured_at, "model_surface": model_surface,
        "chat_url": chat_url, "prompt_id": prompt_id,
        "clip": {"source_video": clip["source_video"],
                 "provenance_class": provenance_class,
                 "start_s": clip["start_s"], "end_s": clip["end_s"],
                 "local_file": clip["local_file"]},
        "response_text": response_text,
        "verification": {"checks": []},
        "source": PASTED_LABEL,
    }
    return validate_run(run)


def _js(o) -> str:
    return json.dumps(o).replace("</", "<\\/")


CSS = """
body{font-family:system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#222;background:#fafafa}
.warn{background:#fff3e0;border:2px solid #ef6c00;border-radius:8px;padding:10px 14px;font-weight:600;margin-bottom:14px}
.card{border:1px solid #ddd;border-radius:10px;padding:14px;background:#fff;margin-bottom:10px}
.tag{font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px;color:#fff;display:inline-block}
.q{background:#9e9e9e}.an{background:#1565c0}.f{background:#c62828}.c{background:#2e7d32}.u{background:#ef6c00}
.pts{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.pts button{padding:6px 12px;border-radius:6px;border:1px solid #888;background:#fff;cursor:pointer}
.pts button.on{background:#2e7d32;color:#fff;border-color:#2e7d32}
video{width:100%;max-width:640px;border-radius:8px;background:#000}
@media (max-width:700px){body{margin:12px auto}.pts button{font-size:12px}}
pre{white-space:pre-wrap;background:#f7f7f7;border:1px solid #e0e0e0;border-radius:8px;padding:12px;font-size:13px}
.err{border-left:4px solid #c62828;padding-left:10px;background:#fff5f5}
.meta{color:#666;font-size:13px}
"""


def render_workflow(clips: list, attempts: list, runs: list,
                    clip_dir: str = "", title: str = "Point reviews",
                    back_href: str = "") -> str:
    validate_workflow(clips, attempts, runs)
    back_link = (f'<p><a href="{html.escape(back_href)}">&larr; Back to review page</a></p>' if back_href else "")
    data = []
    for c in clips:
        v = view_state(c, attempts, runs)
        data.append({
            "id": c["id"], "label": c.get("label", c["id"]),
            "video": (clip_dir.rstrip("/") + "/" + c["local_file"]) if clip_dir else c["local_file"],
            "prov": f"clip: {c['source_video']} {c['start_s']}-{c['end_s']}s",
            "state": v["state"], "error": v["error"], "note": v.get("note"),
            "resp": v["run"]["response_text"] if v["run"] else None,
            "chat": v["run"]["chat_url"] if v["run"] else None,
            "label_trust": overall_label(v["run"]) if v["run"] else None,
            "source": v["run"].get("source") if v["run"] else None,
        })
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style>
<title>{html.escape(title)}</title></head><body>
<h1>{html.escape(title)}</h1>
{back_link}<div class="warn">A review appears only after a real model response is saved for THAT clip. Queued, analyzing and failed clips show no review. Model output is UNVERIFIED, not coach truth.</div>
<div class="pts" id="pts"></div>
<div class="card"><div id="vid"></div><p class="meta" id="prov"></p></div>
<div class="card" id="status"></div>
<script>
const CLIPS = {_js(data)};
let cur = 0;
const NAMES = {{queued:'QUEUED',analyzing:'ANALYZING',failed:'FAILED',completed:'COMPLETED',no_attempt:'NOT SUBMITTED'}};
const CLS = {{queued:'q',analyzing:'an',failed:'f',completed:'c',no_attempt:'q'}};
function esc(s) {{ const d=document.createElement('div'); d.textContent=s; return d.innerHTML; }}
function render() {{
  const pts = document.getElementById('pts'); pts.innerHTML='';
  CLIPS.forEach((c,i)=>{{ const b=document.createElement('button');
    b.textContent=c.label+' ['+NAMES[c.state]+']'; b.className=i===cur?'on':'';
    b.onclick=()=>{{cur=i;render();}}; pts.appendChild(b); }});
  const c = CLIPS[cur];
  const vid = document.getElementById('vid'); vid.innerHTML='';
  const v = document.createElement('video'); v.controls=true; v.preload='auto'; v.src=c.video; vid.appendChild(v);
  document.getElementById('prov').textContent = c.prov;
  const s = document.getElementById('status');
  let h = '<span class="tag '+CLS[c.state]+'">'+NAMES[c.state]+'</span> ';
  if (c.state==='completed') {{
    h += '<span class="tag u">'+esc(c.label_trust)+'</span><p class="meta">chat: '+esc(c.chat)+'</p>'+(c.source?'<p><span class="tag f">'+esc(c.source)+'</span></p>':'')+'<pre>'+esc(c.resp)+'</pre>';
  }} else if (c.state==='failed') {{
    h += '<div class="err"><b>Analysis failed.</b> '+esc(c.error)+'<br>No review exists for this clip. Nothing shown here is from another clip or an earlier run.</div>';
  }} else if (c.state==='analyzing' || c.state==='queued') {{
    h += '<p class="meta">Waiting for a model response. No review yet.</p>';
  }} else {{
    h += '<p class="meta">No analysis has been submitted for this clip.</p>';
  }}
  if (c.note) h += '<p class="meta">'+esc(c.note)+'</p>';
  s.innerHTML = h;
}}
render();
</script></body></html>"""
