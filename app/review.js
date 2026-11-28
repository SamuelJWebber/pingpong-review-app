// Structured point reviews written by a model from still frames ("frames-v1"):
// the prompt, the reply parser and its checks, the form flags, and the practice
// plan that is counted from the reviews. Pure logic. No DOM, no network.
//
// What this can and cannot establish: the checks here look at the FORM of a
// reply (shape, time ranges inside the clip, rubric ids, no measurements). They
// cannot tell whether a model saw what it says it saw. Every review stays
// labelled unverified.
(function (root) {
  const RB = typeof require !== "undefined" ? require("./rubric.js") : root.PPRubric;
  const PROMPT_VERSION = "frames-v1";
  const BOUNDARY_START = ["point_start", "mid_exchange", "between_points", "uncertain"];
  const BOUNDARY_END = ["point_end", "mid_exchange", "between_points", "uncertain"];
  const MAX_OBS_PER_PLAYER = 3, MAX_MOMENTS = 40, MAX_NOT_ASSESSED = 10, TIME_SLACK = 0.5;

  const clock = t => { const c = Math.round(t * 100); return Math.floor(c / 6000) + ":" + ((c % 6000) / 100).toFixed(2).padStart(5, "0"); };

  // o: { images, frames, duration, spacing, profile: { side, hand, level } }
  function buildPrompt(o) {
    const pr = o.profile || {};
    const who = [];
    if ((pr.side === "near" || pr.side === "far") && (pr.hand || pr.level)) {
      const bits = [];
      if (pr.hand === "right" || pr.hand === "left") bits.push("plays " + pr.hand + "-handed");
      if (["beginner", "intermediate", "advanced"].indexOf(pr.level) >= 0) bits.push("rates their own level as " + pr.level);
      if (bits.length) who.push('- The "' + pr.side + '" player ' + bits.join(" and ") + ".");
    }
    const rubric = RB.ITEMS.map(i => "- " + i.id + ": " + i.checks + ". Good: " + i.good + ". Fault: " + i.fault + ".").join("\n");
    return [
      "You are a table tennis coach reviewing one short clip filmed by a fixed camera.",
      "",
      "What you are given",
      "- " + o.images + (o.images === 1 ? " image. It is" : " images. Each is") + " a sheet of still frames from the clip in time order: read left to right, then top to bottom. Every frame is stamped with its time from the start of the clip, like 0:03.25.",
      "- " + o.frames + " frames cover " + o.duration.toFixed(1) + " seconds, about " + o.spacing.toFixed(2) + " seconds apart. Most of the motion between frames is missing, and the ball is small and usually not visible.",
      '- "near" is the player closest to the camera. "far" is the player farthest from the camera. If only one player is visible, call that player "near".',
    ].concat(who, [
      "",
      "What to do",
      '1. boundaries: say whether the clip appears to start at the beginning of a point, in the middle of an exchange, or between points, and the same for the end. If you cannot tell, answer "uncertain".',
      '2. moments: list what happens in time order. Tag a moment "seen" only when it is directly visible in the frames: player position, posture, movement, paddle position, scoreboard digits. Tag it "inferred" when it depends on the ball or on motion between frames: a serve or toss, which stroke was played, a bounce, placement, spin, whether the ball was in or out, who won.',
      "3. outcome: if the frames show how the point ended, say when and how, and what shows it. If they do not, set determinable to false.",
      '4. observations: for each player, up to ' + MAX_OBS_PER_PLAYER + ' things from the rubric that the frames show, each with the time range where it is visible. Mark each "fault" or "good". Describe only what a person looking at the same frames could check. If the frames do not show enough to judge a player, give no observations for that player and say why under not_assessed. No observations is an acceptable answer.',
      "",
      "Rubric (use the id exactly; judge nothing else)",
      rubric,
      "",
      "Rules",
      "- You cannot see the ball's spin, speed or landing spot. Do not comment on them. Do not comment on equipment, tactics or the score.",
      "- If a frame is blurred, a player is turned away or a body part is hidden, leave that item out instead of guessing.",
      "- Frames this far apart hide the moment the racket meets the ball. Judge " + RB.STROKE_LEVEL.join(", ") + " only when a frame clearly shows it.",
      '- Write "seen" and "cue" in plain words. Do not quote angles, speeds or other measurements. No health advice.',
      "- Give times in seconds from the start of the clip, matching the stamps. 0:03.25 is 3.25.",
      "",
      "Return only JSON in this shape, with no text outside it:",
      "{",
      '  "boundaries": {"start": "' + BOUNDARY_START.join(" | ") + '", "end": "' + BOUNDARY_END.join(" | ") + '"},',
      '  "moments": [{"t0": 0.0, "t1": 1.0, "tag": "seen | inferred", "text": "max 25 words"}],',
      '  "outcome": {"determinable": false, "t": null, "text": "max 30 words, or why it cannot be determined"},',
      '  "observations": [{"player": "near | far", "rubric_id": "ready_stance", "verdict": "fault | good", "t0": 0.0, "t1": 1.0, "seen": "max 30 words", "cue": "max 8 words"}],',
      '  "not_assessed": ["plain-language reasons, such as: racket hidden behind the body"]',
      "}",
    ]).join("\n");
  }

  // ---- reading a reply ----
  // The whole reply as JSON; else the body of one code fence; else the text
  // from the first { to the last }. Anything else is not a review.
  function extractJson(text) {
    if (typeof text !== "string" || !text.trim()) throw new Error("The model sent no text.");
    const tries = [text.trim()];
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) tries.push(fence[1].trim());
    const a = text.indexOf("{"), b = text.lastIndexOf("}");
    if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
    for (const t of tries) { try { const v = JSON.parse(t); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch (e) { /* next */ } }
    throw new Error("The reply was not the JSON review that was asked for.");
  }

  const MEASURE = /\d\s*(?:°|degrees?\b|rpm\b|mph\b|km\/h|m\/s)/i;
  const BANNED = /\b(?:rpm|mph|km\/h|pain|pains|painful|injury|injuries|injured)\b/i;
  function textOk(s, where, max) {
    if (typeof s !== "string" || !s.trim()) throw new Error(where + " is empty.");
    if (s.length > max) throw new Error(where + " is too long.");
    if (MEASURE.test(s) || BANNED.test(s)) throw new Error(where + " quotes a measurement or gives health advice, which a review from still frames cannot support.");
    return s.trim();
  }
  function span(o, where, duration) {
    const t0 = o.t0, t1 = o.t1;
    if (typeof t0 !== "number" || typeof t1 !== "number" || !isFinite(t0) || !isFinite(t1)) throw new Error(where + " has no time range.");
    if (t0 < 0 || t1 < t0 || t1 > duration + TIME_SLACK) throw new Error(where + " has a time range outside the clip (0 to " + duration.toFixed(1) + " s).");
    return [Math.round(t0 * 100) / 100, Math.round(Math.min(t1, duration) * 100) / 100];
  }
  const pick = (v, allowed, fallback) => { const s = String(v == null ? "" : v).trim().toLowerCase().replace(/[\s-]+/g, "_"); return allowed.indexOf(s) >= 0 ? s : fallback; };

  // Returns a normalised review, or throws with a sentence the user can read.
  // Unknown extra fields are dropped. `dropped` counts observations past the cap.
  function validateReview(raw, opts) {
    const duration = opts && opts.duration;
    if (!(duration > 0)) throw new Error("clip duration is required to check a review");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("The review is not an object.");
    const b = raw.boundaries;
    if (!b || typeof b !== "object") throw new Error("The review has no clip-boundary answer.");
    const boundaries = { start: pick(b.start, BOUNDARY_START, "uncertain"), end: pick(b.end, BOUNDARY_END, "uncertain") };
    const mIn = raw.moments == null ? [] : raw.moments;
    if (!Array.isArray(mIn) || mIn.length > MAX_MOMENTS) throw new Error("The moments list is missing or too long.");
    const moments = mIn.map((m, i) => {
      if (!m || typeof m !== "object") throw new Error("Moment " + (i + 1) + " is malformed.");
      const tag = pick(m.tag, ["seen", "inferred"], null);
      if (!tag) throw new Error("Moment " + (i + 1) + " is not tagged seen or inferred.");
      const [t0, t1] = span(m, "Moment " + (i + 1), duration);
      return { t0, t1, tag, text: textOk(m.text, "Moment " + (i + 1), 400) };
    });
    const oc = raw.outcome;
    if (!oc || typeof oc !== "object" || typeof oc.determinable !== "boolean") throw new Error("The review does not say whether the ending can be determined.");
    let ot = null;
    if (oc.t != null) {
      if (typeof oc.t !== "number" || !isFinite(oc.t) || oc.t < 0 || oc.t > duration + TIME_SLACK) throw new Error("The outcome time is outside the clip.");
      ot = Math.round(Math.min(oc.t, duration) * 100) / 100;
    }
    const outcome = { determinable: oc.determinable, t: oc.determinable ? ot : null,
      text: oc.determinable ? textOk(oc.text, "The outcome", 500) : (typeof oc.text === "string" && oc.text.trim() ? textOk(oc.text, "The outcome", 500) : "") };
    const oIn = raw.observations;
    if (!Array.isArray(oIn)) throw new Error("The review has no observations list (an empty list is fine).");
    // `dropped` survives a save and load: a stored review carries the count from when it was first read.
    const seenCount = { near: 0, far: 0 }; let dropped = Number.isInteger(raw.dropped) && raw.dropped > 0 && raw.dropped <= 50 ? raw.dropped : 0; const observations = [];
    oIn.forEach((o, i) => {
      const w = "Observation " + (i + 1);
      if (!o || typeof o !== "object") throw new Error(w + " is malformed.");
      const player = pick(o.player, ["near", "far"], null);
      if (!player) throw new Error(w + " does not say near or far.");
      const rubric_id = pick(o.rubric_id, RB.IDS, null);
      if (!rubric_id) throw new Error(w + " uses a rubric id that is not one of the ten.");
      const verdict = pick(o.verdict, ["fault", "good"], null);
      if (!verdict) throw new Error(w + " is not marked fault or good.");
      const [t0, t1] = span(o, w, duration);
      const seen = textOk(o.seen, w, 500);
      const cue = o.cue == null || o.cue === "" ? "" : textOk(o.cue, w + " cue", 120);
      if (seenCount[player] >= MAX_OBS_PER_PLAYER) { dropped++; return; }
      seenCount[player]++; observations.push({ player, rubric_id, verdict, t0, t1, seen, cue });
    });
    const nIn = raw.not_assessed == null ? [] : raw.not_assessed;
    if (!Array.isArray(nIn)) throw new Error("not_assessed is not a list.");
    const not_assessed = nIn.slice(0, MAX_NOT_ASSESSED).map((s, i) => textOk(s, "Not-assessed item " + (i + 1), 300));
    return { boundaries, moments, outcome, observations, not_assessed, dropped };
  }
  function parseReview(text, opts) { return validateReview(extractJson(text), opts); }

  // ---- form flags (mirrors ppperf/claimcheck.py; jstests keep the lists in step) ----
  const BALL_DEPENDENT = ["serv\\w*", "toss\\w*", "bounc\\w*", "land\\w*", "spin\\w*", "topspin", "backspin", "winner",
    "(?:third|fourth|fifth)[- ]ball", "push\\w*", "block\\w*", "loop\\w*", "flick\\w*", "return\\w*", "placement", "in or out",
    "smash\\w*", "forehand\\w*", "backhand\\w*", "chop\\w*", "lob\\w*", "rall(?:y|ies)", "hits?", "hitting",
    "miss(?:es|ed|ing)?", "wins?", "won", "into the net", "contact\\w*"];
  const BODY_PHRASES = ["return(?:s|ed|ing)? to",
    "land(?:s|ed|ing)? on (?:his|her|their|the) (?:\\w+ )?(?:foot|feet|toes|heel|leg)",
    "push(?:es|ed|ing)? off", "block(?:s|ed|ing)? the (?:view|camera)"];
  function ballWords(line) {
    let low = String(line).toLowerCase();
    for (const ph of BODY_PHRASES) low = low.replace(new RegExp("\\b" + ph + "\\b", "g"), " ");
    const out = [];
    for (const w of BALL_DEPENDENT) { const m = low.match(new RegExp("\\b" + w + "\\b")); if (m) out.push(m[0]); }
    return out;
  }
  // Things about the FORM of a review that a reader should know before trusting
  // it. An empty list does not mean the review is right.
  function reviewFlags(review, opts) {
    const flags = [], spacing = (opts && opts.spacing) || 0;
    if (review.boundaries.start !== "point_start" || review.boundaries.end !== "point_end")
      flags.push("The model did not read this clip as one whole point (start: " + review.boundaries.start.replace(/_/g, " ") + ", end: " + review.boundaries.end.replace(/_/g, " ") + "). Advice from a clip cut in the wrong place is often wrong. Check the bounds.");
    review.moments.forEach(m => { if (m.tag === "seen") { const hit = ballWords(m.text); if (hit.length) flags.push("A moment is tagged as seen but describes a ball event (" + hit[0] + ") at " + clock(m.t0) + "."); } });
    review.observations.forEach(o => {
      const hit = ballWords(o.seen);
      if (hit.length) flags.push("The " + o.player + " player's " + o.rubric_id.replace(/_/g, " ") + " note leans on a ball event (" + hit[0] + "), which still frames rarely show.");
      if (spacing > 0.15 && RB.STROKE_LEVEL.indexOf(o.rubric_id) >= 0)
        flags.push("The " + o.player + " player's " + o.rubric_id.replace(/_/g, " ") + " note judges a stroke detail from frames " + spacing.toFixed(2) + " s apart.");
    });
    if (review.outcome.determinable) flags.push("The model says how the point ended. The ball is rarely visible in still frames, so treat that as a guess.");
    if (review.dropped) flags.push(review.dropped + " extra observation" + (review.dropped === 1 ? " was" : "s were") + " dropped (the limit is " + MAX_OBS_PER_PLAYER + " per player).");
    return flags;
  }

  // ---- practice plan: counted from the reviews, no second model call ----
  // A fault becomes a fix only when it shows up in at least 3 different points
  // (2 when fewer than 6 points were reviewed). Ranked by how many points show
  // it; ties go to the more basic item. At most 3 fixes and 2 things done well.
  function buildPlan(s, side) {
    if (side !== "near" && side !== "far") return { ok: false, reason: "Choose which player you are. The plan is built for one player." };
    const reviewed = s.points.filter(p => p.status === "completed" && p.review);
    const pasted = s.points.filter(p => p.status === "completed" && !p.review).length;
    if (!reviewed.length) return { ok: false, reason: "No point has a model review yet.", pasted };
    const need = reviewed.length < 6 ? 2 : 3;
    const g = {};
    for (const p of reviewed) for (const o of p.review.observations) {
      if (o.player !== side) continue;
      const r = g[o.rubric_id] = g[o.rubric_id] || { fault: {}, good: {} };
      (r[o.verdict][p.id] = r[o.verdict][p.id] || []).push({ pointId: p.id, n: p.n, start: p.start, t0: o.t0, t1: o.t1, seen: o.seen, cue: o.cue });
    }
    const order = id => RB.IDS.indexOf(id);
    const flat = m => Object.keys(m).map(k => m[k]).reduce((a, b) => a.concat(b), []).sort((a, b) => a.start - b.start || a.t0 - b.t0);
    const rows = Object.keys(g).map(id => ({ rubric_id: id, faultPoints: Object.keys(g[id].fault).length, goodPoints: Object.keys(g[id].good).length,
      faults: flat(g[id].fault), goods: flat(g[id].good) }));
    const byFault = rows.filter(r => r.faultPoints > 0).sort((a, b) => b.faultPoints - a.faultPoints || order(a.rubric_id) - order(b.rubric_id));
    const fixes = byFault.filter(r => r.faultPoints >= need).slice(0, 3).map((r, i) => ({
      rank: i + 1, rubric_id: r.rubric_id, points: r.faultPoints, of: reviewed.length, goodPoints: r.goodPoints, evidence: r.faults,
      confidence: r.faultPoints > need ? (r.goodPoints ? "medium" : "high") : (reviewed.length < 6 ? "low" : "medium"),
      confidence_reason: r.goodPoints ? "The same item was marked good in " + r.goodPoints + " other point" + (r.goodPoints === 1 ? "" : "s") + "."
        : r.faultPoints > need ? "" : "Seen in the smallest number of points that counts as repeating (" + need + ").",
    }));
    const fixed = fixes.map(f => f.rubric_id);
    const once = byFault.filter(r => fixed.indexOf(r.rubric_id) < 0).map(r => ({ rubric_id: r.rubric_id, points: r.faultPoints, evidence: r.faults }));
    const working = rows.filter(r => r.goodPoints >= 2 && r.goodPoints > r.faultPoints && fixed.indexOf(r.rubric_id) < 0)
      .sort((a, b) => b.goodPoints - a.goodPoints || order(a.rubric_id) - order(b.rubric_id)).slice(0, 2)
      .map(r => ({ rubric_id: r.rubric_id, points: r.goodPoints, evidence: r.goods }));
    const tally = {};
    for (const p of reviewed) for (const t of p.review.not_assessed) { const k = t.toLowerCase(); (tally[k] = tally[k] || { text: t, points: 0 }).points++; }
    const notAssessed = Object.keys(tally).map(k => tally[k]).sort((a, b) => b.points - a.points).slice(0, 6);
    const silent = reviewed.filter(p => !p.review.observations.some(o => o.player === side)).length;
    return { ok: true, side, reviewed: reviewed.length, need, fixes, once, working, notAssessed, silent, pasted,
      loose: reviewed.filter(p => p.review.boundaries.start !== "point_start" || p.review.boundaries.end !== "point_end").length };
  }

  const api = { PROMPT_VERSION, BOUNDARY_START, BOUNDARY_END, MAX_OBS_PER_PLAYER, buildPrompt, extractJson, validateReview, parseReview,
    BALL_DEPENDENT, BODY_PHRASES, ballWords, reviewFlags, buildPlan, clock };
  if (typeof module !== "undefined") module.exports = api; else root.PPReview = api;
})(this);
