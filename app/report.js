// The session written out as a Markdown report: plan, practice card, and every
// point with its review. Text only. No video, no frames, no key. Pure logic.
(function (root) {
  const need = n => typeof require !== "undefined" ? require(n) : null;
  const C = need("./core.js") || root.PPCore, R = need("./review.js") || root.PPReview, RB = need("./rubric.js") || root.PPRubric;
  const clock = R.clock;
  const range = (a, b) => clock(a) + "–" + clock(b);
  const one = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const title = id => (RB.byId(id) || { title: id }).title;

  function planLines(s) {
    const out = [], pl = R.buildPlan(s, s.player);
    if (!pl.ok) { out.push("## Practice plan", "", pl.reason, ""); return out; }
    out.push("## Practice plan for the " + pl.side + " player", "",
      "Counted from " + pl.reviewed + " point" + (pl.reviewed === 1 ? "" : "s") + " reviewed by a model. A fault is listed as a fix only when it shows up in at least " + pl.need + " different points.", "");
    if (pl.loose) out.push(pl.loose + " of those clips " + (pl.loose === 1 ? "was" : "were") + " not read as one whole point, which makes their notes less reliable.", "");
    if (!pl.fixes.length) out.push("No repeating fault was visible in this footage.", "");
    for (const f of pl.fixes) {
      const it = RB.byId(f.rubric_id);
      out.push("### " + f.rank + ". " + it.title + " (seen in " + f.points + " of " + f.of + " points)", "",
        "- Good looks like: " + it.good + ".", "- Common fault: " + it.fault + ".", "- Cue: " + it.cue + ".",
        "- Drill: " + it.drill.name + ". " + it.drill.how + " " + it.drill.dose + ". (A generic drill for this item, not chosen from your footage.)",
        "- Confidence: " + f.confidence + (f.confidence_reason ? ". " + f.confidence_reason : "."), "- Evidence:");
      for (const e of f.evidence) out.push("  - Point " + e.n + " at " + range(e.t0, e.t1) + " in the clip (" + clock(e.start + e.t0) + " in the video): " + one(e.seen));
      out.push("");
    }
    if (pl.once.length) {
      out.push("### Seen, but not often enough to call a pattern", "");
      for (const o of pl.once) out.push("- " + title(o.rubric_id) + ": " + o.points + " point" + (o.points === 1 ? "" : "s") + " (" + o.evidence.map(e => "point " + e.n).join(", ") + ")");
      out.push("");
    }
    if (pl.working.length) {
      out.push("### Working well", "");
      for (const w of pl.working) out.push("- " + title(w.rubric_id) + ": marked good in " + w.points + " points (" + w.evidence.map(e => "point " + e.n + " at " + clock(e.t0)).join(", ") + ")");
      out.push("");
    }
    if (pl.notAssessed.length || pl.silent) {
      out.push("### Could not be judged", "");
      for (const n of pl.notAssessed) out.push("- " + one(n.text) + (n.points > 1 ? " (" + n.points + " points)" : ""));
      if (pl.silent) out.push("- " + pl.silent + " reviewed point" + (pl.silent === 1 ? " has" : "s have") + " no notes at all for the " + pl.side + " player.");
      out.push("");
    }
    if (pl.pasted) out.push(pl.pasted + " pasted response" + (pl.pasted === 1 ? " is" : "s are") + " not counted in the plan: free text cannot be tallied.", "");
    return out;
  }

  function pointLines(s, p) {
    const out = [], head = "### Point " + p.n + " · " + range(p.start, p.end);
    if (p.status === "completed" && p.review) {
      const rv = p.review, run = p.run;
      out.push(head + " · model review", "",
        "Source: " + run.provider + ", " + (run.model || "model not reported") + ", prompt " + run.promptVersion + ", " + run.frames + " frames about " + run.spacing.toFixed(2) + " s apart, " + run.at + (run.truncated ? ". The answer was cut short." : "."), "",
        "Clip read as: start " + rv.boundaries.start.replace(/_/g, " ") + ", end " + rv.boundaries.end.replace(/_/g, " ") + ".", "");
      const flags = R.reviewFlags(rv, { spacing: run.spacing });
      if (flags.length) { out.push("Check before trusting:"); for (const f of flags) out.push("- " + f); out.push(""); }
      if (rv.moments.length) { out.push("Moments:"); for (const m of rv.moments) out.push("- " + range(m.t0, m.t1) + " [" + m.tag + "] " + one(m.text)); out.push(""); }
      out.push("How it ended: " + (rv.outcome.determinable ? (rv.outcome.t != null ? "at " + clock(rv.outcome.t) + ", " : "") + one(rv.outcome.text) : "not determinable from these frames" + (rv.outcome.text ? " (" + one(rv.outcome.text) + ")" : "") + "."), "");
      for (const side of ["near", "far"]) {
        const obs = rv.observations.filter(o => o.player === side); if (!obs.length) continue;
        out.push(side[0].toUpperCase() + side.slice(1) + " player:");
        for (const o of obs) out.push("- " + (o.verdict === "fault" ? "Fix" : "Good") + ", " + title(o.rubric_id) + ", " + range(o.t0, o.t1) + ": " + one(o.seen) + (o.cue ? " Cue: " + one(o.cue) + "." : ""));
        out.push("");
      }
      if (rv.not_assessed.length) { out.push("Could not be judged:"); for (const n of rv.not_assessed) out.push("- " + one(n)); out.push(""); }
    } else if (p.status === "completed") {
      const rv = C.reviewFor(s, p);
      out.push(head + " · pasted response (unverified)", "");
      if (rv.kind === "abstain") out.push("Not shown: " + rv.reason, "");
      else out.push(rv.note, "", String(rv.text).split("\n").map(l => "> " + l).join("\n"), "");
    } else if (p.status === "failed") out.push(head + " · failed", "", "No review exists for this point. Reason recorded: " + one(p.error), "");
    else out.push(head + " · " + (p.suggested ? "suggested from motion, bounds not confirmed" : p.status === "awaiting" ? "waiting for a pasted response" : "not reviewed"), "");
    if (s.practice && s.practice.marks[p.id]) out.push("Practice score: " + C.practiceLabels[s.practice.marks[p.id]] + ".", "");
    return out;
  }

  function markdown(s, o) {
    const now = (o && o.now) || new Date().toISOString();
    const reviewed = s.points.filter(p => p.status === "completed" && p.review).length;
    const who = s.player ? s.player + " player" + (s.profile ? " (" + [s.profile.hand && s.profile.hand + "-handed", s.profile.level].filter(Boolean).join(", ") + ")" : "") : "no player selected";
    const out = ["# Ping pong point review: " + s.video.name, "",
      now.slice(0, 16).replace("T", " ") + " UTC · " + s.points.length + " point" + (s.points.length === 1 ? "" : "s") + " marked · " + reviewed + " reviewed by a model · " + who, "",
      "> Reviews marked \"model\" were written by an AI model from still frames of each clip. No coach has checked them and nothing in them has been confirmed against the footage. Use them to decide what to watch again, not as a verdict.", ""];
    out.push.apply(out, planLines(s));
    if (s.practice) out.push("## Practice card", "", "Cue: " + s.practice.cue, "", "My observations: " + C.practiceSummary(s), "");
    out.push("## Points", "");
    for (const p of s.points) out.push.apply(out, pointLines(s, p));
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }

  const api = { markdown };
  if (typeof module !== "undefined") module.exports = api; else root.PPReport = api;
})(this);
