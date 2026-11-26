"""Build review.html (entry) and workflow.html (status) from saved fixtures."""
import json, sys
sys.path.insert(0, ".")
from ppperf.modelruns import load_runs
from ppperf.playerux import render_run_review
from ppperf.reviewstate import render_workflow

out = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
clip_dir = sys.argv[2] if len(sys.argv) > 2 else "file:///downloads"
spec = json.load(open("ppperf/workflow/state.json"))
runs = load_runs("ppperf/fixtures_modelruns")
open(f"{out}/review.html", "w").write(
    render_run_review(runs, clip_dir=clip_dir, workflow_href="workflow.html"))
open(f"{out}/workflow.html", "w").write(
    render_workflow(spec["clips"], spec["attempts"], runs, clip_dir=clip_dir,
                    back_href="review.html"))
print("built", out)
