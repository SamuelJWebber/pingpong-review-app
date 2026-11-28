// Pure logic for the local review app. No DOM, no network, no backend.
(function (root) {
  const R = typeof require !== "undefined" ? require("./review.js") : root.PPReview;
  const MIN_LEN = 1.0, MIN_RESPONSE = 80;
  const PASTED_LABEL = "USER-PASTED, UNVERIFIED SOURCE. The 80-char and provider-error filters are input hygiene only; they do not show this text came from a real model response.";
  // Label for a review this app requested from a model itself (prompt mode "frames").
  const MODEL_LABEL = "MODEL OUTPUT, UNVERIFIED. An AI model wrote this from still frames of the clip. No coach has checked it and nothing in it has been confirmed against the footage.";
  const ERR_PAT = /(encountering an error|something went wrong|try again later|an error occurred)/i;

  function fingerprint(m) {
    return [m.name, m.size, m.lastModified, Math.round(m.duration * 100) / 100].join("|");
  }
  // Autosave key without the modified time. A phone often reports a new modified
  // time each time the same video is picked from a gallery or cloud folder, which
  // made the exact fingerprint miss a saved session. Name, size and duration match
  // what a session-file import already requires.
  function fingerprintLoose(m) {
    return [m.name, m.size, Math.round(m.duration * 100) / 100].join("|");
  }
  function validateBounds(points, start, end, duration, ignoreId) {
    if (!isFinite(start) || !isFinite(end)) return { ok: false, error: "Start and end must both be set." };
    if (start < 0 || end > duration + 0.05) return { ok: false, error: "Point is outside the video (0 to " + duration.toFixed(1) + "s)." };
    if (end - start < MIN_LEN) return { ok: false, error: "A point must be at least " + MIN_LEN + "s long (end after start)." };
    for (const p of points) {
      if (p.id === ignoreId) continue;
      if (Math.abs(p.start - start) < 0.05 && Math.abs(p.end - end) < 0.05) return { ok: false, error: "Same bounds as point " + p.n + "." };
    }
    const ov = points.filter(p => p.id !== ignoreId && start < p.end && end > p.start).map(p => p.n);
    return { ok: true, warn: ov.length ? "Overlaps point " + ov.join(", ") + "." : "" };
  }
  function newSession(meta) {
    return { v: 1, video: { name: meta.name, size: meta.size, lastModified: meta.lastModified, duration: meta.duration },
      player: null, nextN: 1, points: [] };
  }
  function addPoint(s, start, end) {
    const v = validateBounds(s.points, start, end, s.video.duration);
    if (!v.ok) throw new Error(v.error);
    const p = { id: "pt" + s.nextN, n: s.nextN, start, end, status: "draft", error: null, response: null,
      source: null, promptMode: null, promptText: null, analysisPlayer: null, history: [] };
    s.nextN += 1; s.points.push(p); s.points.sort((a, b) => a.start - b.start);
    return p;
  }
  // Candidate points from the motion scan. They carry suggested:true until the user
  // confirms or edits the bounds, and cannot be analysed before that: a clip cut in
  // the wrong place gives confident, wrong advice (docs/model-test-2026-11-25.md).
  function addSuggested(s, segments) {
    let added = 0, skipped = 0;
    for (const g of segments.slice().sort((a, b) => a.start - b.start)) {
      const start = Math.round(g.start * 100) / 100, end = Math.round(g.end * 100) / 100;
      const v = validateBounds(s.points, start, end, s.video.duration);
      const clash = s.points.some(p => Math.min(p.end, end) - Math.max(p.start, start) > 0.5 * Math.min(p.end - p.start, end - start));
      if (!v.ok || clash) { skipped++; continue; }
      addPoint(s, start, end).suggested = true; added++;
    }
    return { added, skipped };
  }
  function confirmSuggested(s, id) { delete find(s, id).suggested; }
  function find(s, id) { const p = s.points.find(x => x.id === id); if (!p) throw new Error("no such point " + id); return p; }
  function clearRun(p) { if ("review" in p) p.review = null; if ("run" in p) p.run = null; }
  function deletePoint(s, id) {
    find(s, id); s.points = s.points.filter(p => p.id !== id); clearDrafts(s, id);
    if (s.practice) delete s.practice.marks[id];
  }
  function editBounds(s, id, start, end) {
    const p = find(s, id);
    const v = validateBounds(s.points, start, end, s.video.duration, id);
    if (!v.ok) throw new Error(v.error);
    const changed = Math.abs(p.start - start) > 0.01 || Math.abs(p.end - end) > 0.01;
    let discarded = false;
    if (changed) {
      discarded = p.status !== "draft";
      if (discarded) p.history.push("bounds edited: earlier " + p.status + " state discarded");
      p.start = start; p.end = end; p.status = "draft"; p.error = null; p.response = null; p.source = null; p.promptMode = null; p.promptText = null; p.analysisPlayer = null; clearDrafts(s, id);
      clearRun(p); delete p.suggested;
      if (s.practice) delete s.practice.marks[id];
      s.points.sort((a, b) => a.start - b.start);
    }
    return { discarded, warn: v.warn };
  }
  function setPlayer(s, side) {
    if (side !== null && side !== "near" && side !== "far") throw new Error("player must be near or far");
    s.player = side;
  }
  const SIDE_WORD = { near: "nearest to the camera", far: "farthest from the camera" };
  // mode "neutral": the frozen neutral-v1 prompt, no player named. mode "side": same text plus one explicit sentence naming the side.
  function buildPrompt(base, mode, side) {
    if (mode === "neutral") return base;
    if (mode !== "side") throw new Error("prompt mode must be neutral or side");
    if (side !== "near" && side !== "far") throw new Error("Select near or far first for a side-specific prompt.");
    return base + " 3) Then give coaching feedback only for the player " + SIDE_WORD[side] + ". If you cannot tell which player that is, say so.";
  }
  function markSent(s, id, mode, base) {
    const p = find(s, id);
    if (p.status === "completed") throw new Error("Already has a response; reset the point to re-analyze.");
    clearRun(p);
    const text = buildPrompt(base, mode, s.player);
    p.status = "awaiting"; p.error = null; p.promptMode = mode; p.promptText = text;
    p.analysisPlayer = mode === "side" ? s.player : null;
  }
  function markFailed(s, id, text) {
    const p = find(s, id);
    if (p.status !== "awaiting") throw new Error("Only an awaiting point can be marked failed.");
    if (!text || !text.trim()) throw new Error("Describe the failure (what the provider showed).");
    p.status = "failed"; p.error = text.trim(); p.response = null; p.source = null; clearDrafts(s, id);
  }
  function importResponse(s, id, text) {
    const p = find(s, id);
    if (p.status === "draft") throw new Error("Mark the point as sent first, so the response is bound to this clip and player.");
    if (!text || text.trim().length < MIN_RESPONSE) throw new Error("Response too short to be a review (min " + MIN_RESPONSE + " chars).");
    if (ERR_PAT.test(text) && text.trim().length < 400) throw new Error("Text looks like a provider error message, not a review.");
    p.status = "completed"; p.response = text.trim(); p.error = null; p.source = PASTED_LABEL; clearDrafts(s, id);
  }
  // Unsent text typed into the response / failure boxes. Autosaved with the session, never exported, cleared when used or the point goes away.
  function setDraft(s, id, kind, text) {
    find(s, id); if (kind !== "resp" && kind !== "fail") throw new Error("bad draft kind");
    s.drafts = s.drafts || {}; const d = s.drafts[id] = s.drafts[id] || {};
    if (text) d[kind] = text; else delete d[kind];
    if (!Object.keys(d).length) delete s.drafts[id];
  }
  function getDraft(s, id, kind) { return ((s.drafts || {})[id] || {})[kind] || ""; }
  function clearDrafts(s, id) { if (s.drafts) delete s.drafts[id]; }
  // Would this action destroy anything the user may care about? Returns a description or "".
  function lossOf(s, id, action) {
    const p = find(s, id), bits = [];
    if (p.status === "completed") bits.push(p.review ? "the model review" : "the pasted response");
    if (p.status === "failed") bits.push("the recorded failure note");
    if (p.status === "awaiting") bits.push("the awaiting state (which prompt was sent)");
    if (getDraft(s, id, "resp") || getDraft(s, id, "fail")) bits.push("unsent text in the response/failure box");
    if (action !== "reset" && s.practice && s.practice.marks[id]) bits.push("your practice score for this point");
    if (action === "delete") bits.push("the point itself");
    return bits.length ? "This will discard " + bits.join(", ") + "." : "";
  }
  function resetPoint(s, id) {
    const p = find(s, id);
    p.history.push("reset from " + p.status);
    p.status = "draft"; p.error = null; p.response = null; p.source = null; p.promptMode = null; p.promptText = null; p.analysisPlayer = null; clearDrafts(s, id);
    clearRun(p);
  }

  // ---- reviews the app requests from a model itself (prompt mode "frames") ----
  const PROVIDER_RE = /^[a-z0-9][a-z0-9 ._()\/:-]{0,79}$/i;
  function checkRun(run) {
    if (!run || typeof run !== "object" || Array.isArray(run)) throw new Error("model run record missing");
    const keys = ["provider", "model", "promptVersion", "at", "frames", "images", "spacing", "truncated"];
    for (const k of Object.keys(run)) if (keys.indexOf(k) < 0) throw new Error("unknown run field " + k);
    if (typeof run.provider !== "string" || !PROVIDER_RE.test(run.provider)) throw new Error("bad run provider");
    if (typeof run.model !== "string" || run.model.length > 120) throw new Error("bad run model");
    if (run.promptVersion !== R.PROMPT_VERSION) throw new Error("unknown prompt version " + run.promptVersion);
    if (typeof run.at !== "string" || isNaN(Date.parse(run.at))) throw new Error("bad run time");
    if (!Number.isInteger(run.frames) || run.frames < 1 || !Number.isInteger(run.images) || run.images < 1) throw new Error("bad run frame count");
    if (typeof run.spacing !== "number" || !(run.spacing > 0)) throw new Error("bad run frame spacing");
    if (typeof run.truncated !== "boolean") throw new Error("bad run truncated flag");
  }
  function modelTarget(s, id) {
    const p = find(s, id);
    if (p.suggested) throw new Error("Confirm the suggested bounds first.");
    if (p.status === "awaiting") throw new Error("This point is waiting for a pasted response. Reset it first.");
    return p;
  }
  // o: { text (verbatim reply), review (parsed), run, promptText }. The review is
  // checked again here against THIS point's length, so a reply can only be stored
  // on the clip it was written for.
  function recordModelReview(s, id, o) {
    const p = modelTarget(s, id);
    checkRun(o.run);
    if (typeof o.text !== "string" || !o.text.trim()) throw new Error("empty model reply");
    const review = R.validateReview(o.review, { duration: p.end - p.start });
    if (p.status !== "draft") p.history.push("model review replaced an earlier " + p.status + " state");
    p.status = "completed"; p.response = o.text; p.error = null; p.source = MODEL_LABEL; p.promptMode = "frames";
    p.promptText = String(o.promptText || ""); p.analysisPlayer = null; p.review = review; p.run = o.run; clearDrafts(s, id);
  }
  function recordModelFailure(s, id, o) {
    const p = modelTarget(s, id);
    checkRun(o.run);
    if (!o.error || !String(o.error).trim()) throw new Error("a failure needs its reason");
    p.status = "failed"; p.error = String(o.error).trim().slice(0, 2000); p.response = null; p.source = null; p.promptMode = "frames";
    p.promptText = String(o.promptText || ""); p.analysisPlayer = null; p.review = null; p.run = o.run; clearDrafts(s, id);
  }
  const HANDS = ["right", "left"], LEVELS = ["beginner", "intermediate", "advanced"];
  function validateProfile(pr) {
    if (!pr || typeof pr !== "object" || Array.isArray(pr) || Object.keys(pr).some(k => k !== "hand" && k !== "level") ||
        (pr.hand != null && HANDS.indexOf(pr.hand) < 0) || (pr.level != null && LEVELS.indexOf(pr.level) < 0))
      throw new Error("Invalid player profile.");
  }
  function setProfile(s, key, value) {
    const pr = Object.assign({ hand: null, level: null }, s.profile || {});
    pr[key] = value || null; validateProfile(pr);
    if (pr.hand || pr.level) s.profile = pr; else delete s.profile;
  }
  // What may be shown for this point given the currently selected player.
  function reviewFor(s, p) {
    if (p.status !== "completed") return { kind: "none", status: p.status };
    if (p.promptMode === "frames")
      return { kind: "structured", review: p.review, run: p.run, source: p.source, side: s.player || null,
        note: s.player ? "Notes for the " + s.player + " player come first. Which person the model took as near or far is unverified."
          : "No player selected, so notes for both players are shown, labelled near and far." };
    if (p.promptMode === "neutral")
      return { kind: "review", scope: "clip", text: p.response, source: p.source,
        note: "Clip-level response. The prompt did not name a player, so this is NOT advice for the " + (s.player || "selected") + " player. Any near/far statements are the model's own and unverified." };
    if (!s.player) return { kind: "abstain", reason: "No player selected." };
    if (p.analysisPlayer !== s.player)
      return { kind: "abstain", reason: "This response was requested for the " + p.analysisPlayer + " player. No advice was requested for the " + s.player + " player; nothing is carried over." };
    return { kind: "review", scope: "side", text: p.response, source: p.source,
      note: "Requested for the " + p.analysisPlayer + " player as selected by the user. Whether the model coached the right person is unverified." };
  }
  function parseTimestamps(text) {
    const out = [], re = /\b(\d{1,2}):([0-5]\d)(?:\.(\d+))?\b/g; let m;
    while ((m = re.exec(text))) out.push({ index: m.index, length: m[0].length, seconds: +m[1] * 60 + +m[2] + (m[3] ? +("0." + m[3]) : 0) });
    return out;
  }
  // Model timestamps are assumed relative to the clip start. This is an assumption, shown in the UI.
  function seekTarget(p, rel) {
    const abs = p.start + rel;
    return abs > p.end + 0.05 ? { ok: false, abs: null } : { ok: true, abs: Math.max(p.start, abs) };
  }
  function ffmpegCut(video, p) {
    return "ffmpeg -ss " + p.start.toFixed(2) + " -to " + p.end.toFixed(2) + ' -i "' + video.name + '" -c:v libx264 -an point-' + p.n + ".mp4";
  }

  const practiceLabels = Object.freeze({met: "Met cue", missed: "Missed cue", unclear: "Unclear", ineligible: "No opportunity"});
  function newPracticeCard(cue) {
    cue = cue.trim();
    if (!cue || cue.length > 200 || /[\r\n]/.test(cue)) throw new Error("Use a single line of 1–200 characters for the cue.");
    return {cue, marks: {}};
  }
  function setPracticeMark(s, id, mark) {
    find(s, id);
    if (!s.practice) throw new Error("Set the practice cue first.");
    if (mark === "") delete s.practice.marks[id];
    else if (Object.hasOwn(practiceLabels, mark)) s.practice.marks[id] = mark;
    else throw new Error("Unknown practice score.");
  }
  function validatePractice(practice, points) {
    if (!practice || Object.keys(practice).some(k => k !== "cue" && k !== "marks") ||
        typeof practice.cue !== "string" || !practice.cue.trim() || practice.cue.length > 200 ||
        /[\r\n]/.test(practice.cue) || !practice.marks || typeof practice.marks !== "object" || Array.isArray(practice.marks))
      throw new Error("Invalid practice card.");
    const ids = new Set(points.map(p => p.id));
    for (const [id, mark] of Object.entries(practice.marks)) {
      if (!ids.has(id) || typeof mark !== "string" || !Object.hasOwn(practiceLabels, mark))
        throw new Error("Invalid point or score on practice card.");
    }
  }
  function practiceSummary(s) {
    const counts = {met: 0, missed: 0, unclear: 0, ineligible: 0, unrated: 0};
    for (const p of s.points) counts[s.practice.marks[p.id] || "unrated"]++;
    const rated = counts.met + counts.missed;
    const rate = rated ? counts.met + "/" + rated + " met (" + Math.round(100 * counts.met / rated) + "%)" : "No scored opportunities";
    return rate + " · " + counts.unclear + " unclear · " + counts.ineligible + " with no opportunity · " + counts.unrated + " unmarked";
  }
  function practiceCard(s) {
    const clock = t => {
      const ticks = Math.round(t * 100);
      return Math.floor(ticks / 6000) + ":" + ((ticks % 6000) / 100).toFixed(2).padStart(5, "0");
    };
    const lines = ["Table tennis practice card", s.video.name, "", "My cue: " + s.practice.cue,
      "My observations: " + practiceSummary(s), "", "Points in the source video"];
    for (const p of s.points) lines.push("Point " + p.n + "  " + clock(p.start) + "–" + clock(p.end) + "  " +
      (practiceLabels[s.practice.marks[p.id]] || "Unmarked"));
    lines.push("", "Next session: use the same cue and point-selection rule.", "Date: __________  Met: _____  Missed: _____  Unclear: _____  No opportunity: _____",
      "Success rate = met / (met + missed).");
    return lines.join("\n") + "\n";
  }
  function load(raw) {
    if (!raw) return { session: null };
    try {
      const s = JSON.parse(raw);
      if (s.v !== 1 || !Array.isArray(s.points)) throw new Error("bad shape");
      if ("practice" in s) validatePractice(s.practice, s.points);
      if ("profile" in s) validateProfile(s.profile);
      for (const p of s.points) {
        if (["draft", "awaiting", "failed", "completed"].indexOf(p.status) < 0) throw new Error("bad status");
        if (p.status === "completed" && !p.response) throw new Error("completed without response");
        if (p.status !== "completed" && p.response) throw new Error("response on non-completed point");
        if (p.status !== "draft" && ["neutral", "side", "frames"].indexOf(p.promptMode) < 0) throw new Error("missing prompt mode");
        if ("suggested" in p && (p.suggested !== true || p.status !== "draft")) throw new Error("bad suggested flag");
        if (p.promptMode === "frames") {
          if (p.status !== "completed" && p.status !== "failed") throw new Error("model run on a point that is neither completed nor failed");
          checkRun(p.run);
          if (p.status === "completed") {
            if (p.source !== MODEL_LABEL) throw new Error("model review lacks the UNVERIFIED label");
            p.review = R.validateReview(p.review, { duration: p.end - p.start });
          } else if (p.review) throw new Error("review on a failed point");
        } else if (p.review || p.run) throw new Error("model review on a point the app did not analyse");
        if (p.promptMode === "side" && p.analysisPlayer !== "near" && p.analysisPlayer !== "far") throw new Error("side prompt without side");
      }
      return { session: s };
    } catch (e) { return { session: null, warning: "Saved data was unreadable and was ignored: " + e.message }; }
  }

  // ---- full session export / strict import ----
  const POINT_KEYS = ["id","n","start","end","status","error","response","source","promptMode","promptText","analysisPlayer","history"];
  // Version 3 adds, per point and all optional: suggested, run, review; and the
  // top-level profile. A session that uses none of them still exports as 1 or 2.
  const V3_POINT_KEYS = ["suggested", "run", "review"];
  function sessionVersion(s) {
    if (s.profile || s.points.some(p => p.suggested || p.run || p.review)) return 3;
    return s.practice ? 2 : 1;
  }
  function exportSession(s) {
    const version = sessionVersion(s);
    const points = version === 3 ? s.points : s.points.map(p => { const q = {}; for (const k of POINT_KEYS) q[k] = p[k]; return q; });
    return JSON.stringify({ schema: "pp-session", version, note: "Statuses are user-recorded. Pasted responses and model reviews are UNVERIFIED. Contains no video bytes, no frames and no API key.",
      video: s.video, player: s.player, nextN: s.nextN, points, practice: s.practice, profile: s.profile }, null, 1);
  }
  function importSession(raw, meta) {
    let o; try { o = JSON.parse(raw); } catch (e) { throw new Error("Not valid JSON."); }
    const bad = m => { throw new Error("Import rejected: " + m); };
    if (!o || o.schema !== "pp-session" || ![1, 2, 3].includes(o.version)) bad("not a pp-session v1, v2 or v3 file.");
    const top = ["schema","version","note","video","player","nextN","points"];
    if (o.version >= 2) top.push("practice");
    if (o.version === 3) top.push("profile");
    const pointKeys = o.version === 3 ? POINT_KEYS.concat(V3_POINT_KEYS) : POINT_KEYS;
    for (const k of Object.keys(o)) if (top.indexOf(k) < 0) bad("unknown field " + k + ".");
    const v = o.video || {};
    if (v.name !== meta.name) bad("file name differs (session " + v.name + ", selected " + meta.name + ").");
    if (v.size !== meta.size) bad("file size differs: this session belongs to a different file.");
    if (Math.abs(v.duration - meta.duration) > 0.05) bad("video duration differs: this session belongs to a different file.");
    if (o.player !== null && o.player !== "near" && o.player !== "far") bad("bad player.");
    if (!Array.isArray(o.points) || !Number.isInteger(o.nextN)) bad("bad points list.");
    const ids = {}, ns = {};
    o.points.forEach((p, i) => {
      if (!p || typeof p !== "object") bad("point " + i + " malformed.");
      for (const k of Object.keys(p)) if (pointKeys.indexOf(k) < 0) bad("unknown point field " + k + ".");
      for (const k of POINT_KEYS) if (!(k in p)) bad("point " + i + " missing " + k + ".");
      if (typeof p.start !== "number" || typeof p.end !== "number" || !isFinite(p.start) || !isFinite(p.end)) bad("point " + i + " bounds not numbers.");
      if (p.start < 0 || p.end > meta.duration + 0.05 || p.end - p.start < MIN_LEN) bad("point " + i + " bounds invalid.");
      if (ids[p.id] || ns[p.n]) bad("duplicate point id.");
      ids[p.id] = ns[p.n] = 1;
      if (!Number.isInteger(p.n) || p.n >= o.nextN) bad("point numbering inconsistent.");
      if (p.status === "completed" && p.source !== (p.promptMode === "frames" ? MODEL_LABEL : PASTED_LABEL)) bad("point " + p.n + " response lacks the UNVERIFIED label.");
      if (typeof p.response === "string" && p.response.length > 200000) bad("response too large.");
      if (!Array.isArray(p.history) || !p.history.every(h => typeof h === "string")) bad("bad history.");
      if (p.status === "draft" && (p.response || p.error || p.promptMode || p.analysisPlayer)) bad("draft point carries state.");
      if (p.status === "failed" && (!p.error || p.response)) bad("failed point inconsistent.");
      if (p.status === "completed" && p.promptMode !== "frames" && p.response && p.response.trim().length < MIN_RESPONSE) bad("short response.");
    });
    const sess = { v: 1, video: { name: meta.name, size: meta.size, lastModified: meta.lastModified, duration: meta.duration },
      player: o.player, nextN: o.nextN, points: o.points };
    if (o.version === 2 && !o.practice) bad("missing practice card.");
    if (o.practice) sess.practice = o.practice;
    if (o.profile) sess.profile = o.profile;
    const chk = load(JSON.stringify(sess)); if (!chk.session) bad(chk.warning);
    return sess;
  }
  const api = { newPracticeCard, setPracticeMark, practiceLabels, practiceSummary, practiceCard, setDraft, getDraft, clearDrafts, lossOf, buildPrompt, exportSession, importSession, fingerprint, validateBounds, newSession, addPoint, deletePoint, editBounds, setPlayer, markSent, markFailed,
    importResponse, resetPoint, reviewFor, parseTimestamps, seekTarget, ffmpegCut, load, PASTED_LABEL, MIN_LEN,
    MODEL_LABEL, fingerprintLoose, addSuggested, confirmSuggested, recordModelReview, recordModelFailure, checkRun, setProfile, sessionVersion };
  if (typeof module !== "undefined") module.exports = api; else root.PPCore = api;
})(this);
