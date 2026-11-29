// Model review, frames, motion, providers, plan and report: pure-logic tests.
// Every review text here is SYNTHETIC test data written for these tests. None of
// it is model output and none of it describes real footage.
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const C = require("../app/core.js"), R = require("../app/review.js"), RB = require("../app/rubric.js");
const F = require("../app/frames.js"), M = require("../app/motion.js"), P = require("../app/providers.js"), REP = require("../app/report.js");

const meta = { name: "m.mp4", size: 10, lastModified: 1, duration: 120 };
const run = o => Object.assign({ provider: "test provider", model: "test-model", promptVersion: R.PROMPT_VERSION, at: "2026-11-28T08:00:00.000Z", frames: 24, images: 4, spacing: 0.25, truncated: false }, o || {});
const obs = (player, rubric_id, verdict, t0, t1) => ({ player, rubric_id, verdict, t0, t1, seen: "Synthetic: stands upright with the racket low.", cue: "Knees bent" });
const rawReview = o => Object.assign({
  boundaries: { start: "point_start", end: "point_end" },
  moments: [{ t0: 0, t1: 1, tag: "seen", text: "Synthetic: both players stand at the table." }, { t0: 1, t1: 2.5, tag: "inferred", text: "Synthetic: a serve is probably played." }],
  outcome: { determinable: false, t: null, text: "" },
  observations: [obs("near", "ready_stance", "fault", 0.5, 1.5)],
  not_assessed: ["Synthetic: racket hidden behind the body"],
}, o || {});
const store = (s, p, review, r) => C.recordModelReview(s, p.id, { text: JSON.stringify(review), review, run: r || run(), promptText: "PROMPT" });

// ---------------- rubric and prompt ----------------
test("rubric has the ten items, each with a cue, a countable cue and a drill", () => {
  assert.equal(RB.ITEMS.length, 10);
  assert.equal(new Set(RB.IDS).size, 10);
  for (const i of RB.ITEMS) for (const k of ["title", "checks", "good", "fault", "cue", "count"]) assert.ok(i[k] && typeof i[k] === "string", i.id + "." + k);
  for (const i of RB.ITEMS) { assert.ok(i.drill.name && i.drill.how && i.drill.dose, i.id); assert.ok(i.cue.split(" ").length <= 8, i.id + " cue is at most 8 words"); }
  for (const id of RB.STROKE_LEVEL) assert.ok(RB.byId(id), id);
});
test("prompt states what the model is given, names every rubric id, and asks for JSON only", () => {
  const p = R.buildPrompt({ images: 4, frames: 24, duration: 6, spacing: 0.26, profile: { side: "near", hand: "left", level: "beginner" } });
  assert.match(p, /4 images\. Each is a sheet of still frames/);
  assert.match(p, /24 frames cover 6\.0 seconds, about 0\.26 seconds apart/);
  for (const id of RB.IDS) assert.ok(p.includes("- " + id + ": "), id);
  assert.match(p, /The "near" player plays left-handed and rates their own level as beginner\./);
  assert.match(p, /Return only JSON in this shape/);
  assert.match(p, /No observations is an acceptable answer/);
  assert.match(p, /set determinable to false/);
  const none = R.buildPrompt({ images: 1, frames: 6, duration: 1.2, spacing: 0.2 });
  assert.match(none, /1 image\. It is a sheet/);
  assert.doesNotMatch(none, /plays (left|right)-handed/);
  // a side with nothing known about the player adds no line
  assert.doesNotMatch(R.buildPrompt({ images: 1, frames: 6, duration: 1.2, spacing: 0.2, profile: { side: "far" } }), /"far" player (plays|rates)/);
});

// ---------------- reading a reply ----------------
test("a reply is read as bare JSON, a fenced block, or JSON with a sentence around it", () => {
  const j = JSON.stringify(rawReview());
  for (const text of [j, "```json\n" + j + "\n```", "Here is the review.\n" + j + "\nThanks."]) {
    const r = R.parseReview(text, { duration: 6 });
    assert.equal(r.observations.length, 1); assert.equal(r.boundaries.start, "point_start"); assert.equal(r.dropped, 0);
  }
  assert.throws(() => R.parseReview("I could not see the clip.", { duration: 6 }), /not the JSON review/);
  assert.throws(() => R.parseReview("", { duration: 6 }), /no text/);
  assert.throws(() => R.parseReview("[1,2]", { duration: 6 }), /not the JSON review/);
});
test("validation is idempotent, so a stored review survives save and load unchanged", () => {
  const once = R.validateReview(rawReview({ moments: [{ t0: 0.004, t1: 6.3, tag: "SEEN", text: " Synthetic: players stand. " }] }), { duration: 6 });
  assert.equal(once.moments[0].t1, 6); assert.equal(once.moments[0].tag, "seen"); assert.equal(once.moments[0].text, "Synthetic: players stand.");
  assert.deepEqual(R.validateReview(once, { duration: 6 }), once);
});
test("a review is rejected when it breaks the contract", () => {
  const bad = (o, re) => assert.throws(() => R.validateReview(rawReview(o), { duration: 6 }), re);
  bad({ boundaries: null }, /clip-boundary/);
  bad({ outcome: { text: "x" } }, /whether the ending can be determined/);
  bad({ observations: "none" }, /no observations list/);
  bad({ observations: [obs("left", "ready_stance", "fault", 0, 1)] }, /near or far/);
  bad({ observations: [obs("near", "grip", "fault", 0, 1)] }, /not one of the ten/);
  bad({ observations: [obs("near", "ready_stance", "weak", 0, 1)] }, /fault or good/);
  bad({ observations: [obs("near", "ready_stance", "fault", 5, 9)] }, /outside the clip/);
  bad({ observations: [obs("near", "ready_stance", "fault", 3, 2)] }, /outside the clip/);
  bad({ observations: [Object.assign(obs("near", "ready_stance", "fault", 0, 1), { t0: "0" })] }, /no time range/);
  bad({ moments: [{ t0: 0, t1: 1, tag: "maybe", text: "Synthetic." }] }, /tagged seen or inferred/);
  bad({ outcome: { determinable: true, t: 40, text: "Synthetic." } }, /outcome time is outside/);
  bad({ outcome: { determinable: true, t: 2, text: "" } }, /outcome is empty/);
  // the spec's content checks: no measurements, no health advice
  bad({ observations: [Object.assign(obs("near", "elbow", "fault", 0, 1), { seen: "Synthetic: elbow bent at 95 degrees." })] }, /measurement or gives health advice/);
  bad({ observations: [Object.assign(obs("near", "balance", "fault", 0, 1), { cue: "Avoid knee pain" })] }, /measurement or gives health advice/);
  bad({ moments: [{ t0: 0, t1: 1, tag: "inferred", text: "Synthetic: the ball leaves at 40 mph." }] }, /measurement or gives health advice/);
  assert.throws(() => R.validateReview(rawReview(), {}), /duration is required/);
});
test("unknown boundary words fall back to uncertain, and extra observations are dropped and counted", () => {
  const many = ["ready_stance", "balance", "footwork", "recovery", "table_distance"].map(id => obs("near", id, "fault", 0, 1));
  const r = R.validateReview(rawReview({ boundaries: { start: "Mid Exchange", end: "who knows" }, observations: many.concat([obs("far", "balance", "good", 0, 1)]) }), { duration: 6 });
  assert.deepEqual(r.boundaries, { start: "mid_exchange", end: "uncertain" });
  assert.equal(r.observations.filter(o => o.player === "near").length, R.MAX_OBS_PER_PLAYER);
  assert.equal(r.observations.filter(o => o.player === "far").length, 1);
  assert.equal(r.dropped, 2);
  assert.ok(R.reviewFlags(r, { spacing: 0.1 }).some(f => /2 extra observations were dropped/.test(f)));
  assert.equal(R.validateReview(r, { duration: 6 }).dropped, 2, "the count survives a save and load");
  assert.deepEqual(R.validateReview(r, { duration: 6 }), r);
});

// ---------------- form flags ----------------
test("flags name what a reader should check; no flags does not mean the review is right", () => {
  assert.deepEqual(R.reviewFlags(R.validateReview(rawReview(), { duration: 6 }), { spacing: 0.1 }), []);
  const r = R.validateReview(rawReview({
    boundaries: { start: "mid_exchange", end: "point_end" },
    moments: [{ t0: 0, t1: 1, tag: "seen", text: "Synthetic: the far player hits a forehand smash." }],
    outcome: { determinable: true, t: 4, text: "Synthetic: the near player stops playing." },
    observations: [Object.assign(obs("near", "contact_point", "fault", 1, 2), { seen: "Synthetic: he misses the ball beside his hip." })],
  }), { duration: 6 });
  const f = R.reviewFlags(r, { spacing: 0.26 }).join(" | ");
  assert.match(f, /did not read this clip as one whole point \(start: mid exchange, end: point end\)/);
  assert.match(f, /tagged as seen but describes a ball event \(smash\) at 0:00\.00/);
  assert.match(f, /contact point note leans on a ball event \(misses\)/);
  assert.match(f, /judges a stroke detail from frames 0\.26 s apart/);
  assert.match(f, /says how the point ended/);
});
test("the ball-word lists are the same as ppperf/claimcheck.py", () => {
  const py = fs.readFileSync(path.join(__dirname, "../ppperf/claimcheck.py"), "utf8");
  const tuple = name => { const m = py.match(new RegExp(name + " = \\(([\\s\\S]*?)\\n\\)")); assert.ok(m, name); return [...m[1].matchAll(/r"((?:[^"\\]|\\.)*)"/g)].map(x => x[1]); };
  assert.deepEqual(R.BALL_DEPENDENT, tuple("BALL_DEPENDENT"));
  assert.deepEqual(R.BODY_PHRASES, tuple("BODY_PHRASES"));
  assert.deepEqual(R.ballWords("He returns to a ready stance and lands on his left foot."), []);
  assert.deepEqual(R.ballWords("He pushes off his back foot."), []);
  assert.deepEqual(R.ballWords("She hits a backhand that wins the rally."), ["backhand", "rally", "hits", "wins"]);
});

// ---------------- session: model reviews, suggestions, profile ----------------
test("a model review is stored on its own clip with the unverified label and its run record", () => {
  const s = C.newSession(meta); C.setPlayer(s, "near"); const a = C.addPoint(s, 5, 11), b = C.addPoint(s, 20, 26);
  store(s, a, rawReview());
  assert.equal(a.status, "completed"); assert.equal(a.promptMode, "frames"); assert.match(a.source, /MODEL OUTPUT, UNVERIFIED/);
  assert.equal(a.source, C.MODEL_LABEL); assert.equal(a.run.frames, 24); assert.equal(a.promptText, "PROMPT");
  assert.equal(b.status, "draft"); assert.equal(b.response, null);
  const v = C.reviewFor(s, a);
  assert.equal(v.kind, "structured"); assert.equal(v.side, "near"); assert.match(v.note, /unverified/);
  C.setPlayer(s, null); assert.match(C.reviewFor(s, a).note, /both players/);
  // a review written for a longer clip does not fit a shorter one
  const short = C.addPoint(s, 40, 42);
  assert.throws(() => store(s, short, rawReview({ observations: [obs("near", "balance", "fault", 3, 4)] })), /outside the clip/);
  assert.equal(short.status, "draft");
  assert.throws(() => C.recordModelReview(s, b.id, { text: "x", review: rawReview(), run: run({ promptVersion: "other" }) }), /unknown prompt version/);
  assert.throws(() => C.recordModelReview(s, b.id, { text: "x", review: rawReview(), run: run({ extra: 1 }) }), /unknown run field/);
  assert.throws(() => C.recordModelReview(s, b.id, { text: " ", review: rawReview(), run: run() }), /empty model reply/);
});
test("a model failure keeps no review, and a retry can replace it", () => {
  const s = C.newSession(meta); const a = C.addPoint(s, 5, 11);
  assert.throws(() => C.recordModelFailure(s, a.id, { error: " ", run: run() }), /needs its reason/);
  C.recordModelFailure(s, a.id, { error: "Synthetic: rate limited", run: run(), promptText: "PROMPT" });
  assert.equal(a.status, "failed"); assert.equal(a.response, null); assert.equal(a.review, null); assert.equal(C.reviewFor(s, a).kind, "none");
  assert.ok(C.load(JSON.stringify(s)).session);
  store(s, a, rawReview()); assert.equal(a.status, "completed"); assert.match(a.history.join(), /replaced an earlier failed state/);
  assert.match(C.lossOf(s, a.id, "reset"), /the model review/);
  C.resetPoint(s, a.id); assert.equal(a.review, null); assert.equal(a.run, null); assert.equal(a.status, "draft");
  store(s, a, rawReview()); C.editBounds(s, a.id, 5, 12); assert.equal(a.review, null); assert.equal(a.status, "draft");
  // a point waiting for a pasted response is not silently overwritten
  C.markSent(s, a.id, "neutral", "BASE"); assert.throws(() => store(s, a, rawReview()), /waiting for a pasted response/);
});
test("suggested points must be confirmed before a model may review them", () => {
  const s = C.newSession(meta); const manual = C.addPoint(s, 30, 36);
  const r = C.addSuggested(s, [{ start: 50, end: 58 }, { start: 5.004, end: 12 }, { start: 31, end: 35 }, { start: 100, end: 100.4 }, { start: 110, end: 130 }]);
  assert.deepEqual(r, { added: 2, skipped: 3 });     // overlap with the manual point, too short, outside the video
  assert.deepEqual(s.points.map(p => [p.start, !!p.suggested]), [[5, true], [30, false], [50, true]]);
  const sug = s.points[0];
  assert.throws(() => store(s, sug, rawReview()), /Confirm the suggested bounds first/);
  assert.ok(C.load(JSON.stringify(s)).session);
  C.confirmSuggested(s, sug.id); assert.ok(!("suggested" in sug)); store(s, sug, rawReview());
  C.editBounds(s, s.points[2].id, 50, 57); assert.ok(!("suggested" in s.points[2]), "editing the bounds confirms them");
  assert.ok(!manual.suggested);
});
test("profile is validated and removed when emptied", () => {
  const s = C.newSession(meta);
  C.setProfile(s, "hand", "left"); C.setProfile(s, "level", "beginner"); assert.deepEqual(s.profile, { hand: "left", level: "beginner" });
  assert.throws(() => C.setProfile(s, "hand", "both"), /Invalid player profile/);
  C.setProfile(s, "hand", ""); C.setProfile(s, "level", null); assert.ok(!("profile" in s));
});
test("session files: version 3 only when the new features are used; round trip is exact", () => {
  const s = C.newSession(meta); C.setPlayer(s, "near");
  const a = C.addPoint(s, 5, 11), b = C.addPoint(s, 20, 26), c = C.addPoint(s, 30, 36);
  assert.equal(JSON.parse(C.exportSession(s)).version, 1);
  store(s, a, rawReview()); C.recordModelFailure(s, b.id, { error: "Synthetic failure", run: run(), promptText: "PROMPT" });
  C.addSuggested(s, [{ start: 60, end: 70 }]); C.setProfile(s, "hand", "right");
  s.practice = C.newPracticeCard("Knees bent"); C.setPracticeMark(s, c.id, "met");
  const raw = C.exportSession(s), o = JSON.parse(raw);
  assert.equal(o.version, 3); assert.ok(!raw.includes("api")  || /no API key/.test(o.note));
  const t = C.importSession(raw, meta);
  assert.deepEqual(t.points, s.points); assert.deepEqual(t.profile, s.profile); assert.deepEqual(t.practice, s.practice);
  assert.equal(C.reviewFor(t, t.points[0]).kind, "structured");
  // resetting everything new drops the file back to the older versions, without the new keys
  C.resetPoint(s, a.id); C.resetPoint(s, b.id); C.deletePoint(s, s.points[3].id); C.setProfile(s, "hand", null);
  const v2 = JSON.parse(C.exportSession(s)); assert.equal(v2.version, 2); assert.ok(!("review" in v2.points[0]) && !("run" in v2.points[0]) && !("profile" in v2));
  assert.ok(C.importSession(JSON.stringify(v2), meta));
});
test("version 3 import rejects tampering with reviews, labels and run records", () => {
  const mk = () => { const s = C.newSession(meta); const a = C.addPoint(s, 5, 11); store(s, a, rawReview()); C.addSuggested(s, [{ start: 60, end: 70 }]); return s; };
  const mut = f => { const o = JSON.parse(C.exportSession(mk())); f(o); return JSON.stringify(o); };
  const rej = (f, re) => assert.throws(() => C.importSession(mut(f), meta), re);
  rej(o => { o.points[0].source = "VERIFIED by a coach"; }, /UNVERIFIED label/);
  rej(o => { o.points[0].review.observations[0].rubric_id = "grip"; }, /not one of the ten/);
  rej(o => { o.points[0].review.observations[0].t1 = 99; }, /outside the clip/);
  rej(o => { o.points[0].run.promptVersion = "frames-v9"; }, /unknown prompt version/);
  rej(o => { delete o.points[0].run; }, /model run record missing/);
  rej(o => { o.points[0].review = null; }, /not an object/);
  rej(o => { o.points[1].suggested = "yes"; }, /bad suggested flag/);
  rej(o => { o.points[1].review = { boundaries: {} }; }, /did not analyse/);
  rej(o => { o.profile = { hand: "both" }; }, /Invalid player profile/);
  rej(o => { o.points[0].extra = 1; }, /unknown point field/);
  // the new keys are not accepted in an older-version file
  rej(o => { o.version = 2; o.practice = { cue: "x", marks: {} }; }, /unknown point field (suggested|run|review)/);
  assert.equal(C.sessionVersion(mk()), 3);
});
test("autosave key ignores the modified time; the exact key still exists for old saves", () => {
  assert.equal(C.fingerprintLoose(meta), C.fingerprintLoose({ ...meta, lastModified: 999 }));
  assert.notEqual(C.fingerprint(meta), C.fingerprint({ ...meta, lastModified: 999 }));
  assert.notEqual(C.fingerprintLoose(meta), C.fingerprintLoose({ ...meta, size: 11 }));
});

// ---------------- practice plan ----------------
function planned(n, perPoint) {
  const s = C.newSession({ ...meta, duration: 600 }); C.setPlayer(s, "near");
  for (let i = 0; i < n; i++) { const p = C.addPoint(s, 10 + i * 20, 16 + i * 20); store(s, p, rawReview({ observations: perPoint(i), not_assessed: i % 2 ? ["Synthetic: racket hidden behind the body"] : [] })); }
  return s;
}
test("a fault becomes a fix only when it repeats: 3 points, or 2 when fewer than 6 were reviewed", () => {
  const four = planned(4, i => i < 2 ? [obs("near", "recovery", "fault", 1, 2)] : i === 2 ? [obs("near", "footwork", "fault", 1, 2)] : []);
  let pl = R.buildPlan(four, "near");
  assert.equal(pl.need, 2); assert.deepEqual(pl.fixes.map(f => [f.rubric_id, f.points, f.of, f.confidence]), [["recovery", 2, 4, "low"]]);
  assert.deepEqual(pl.once.map(o => o.rubric_id), ["footwork"]); assert.equal(pl.silent, 1);
  const eight = planned(8, i => i < 2 ? [obs("near", "recovery", "fault", 1, 2)] : i < 5 ? [obs("near", "footwork", "fault", 1, 2)] : []);
  pl = R.buildPlan(eight, "near");
  assert.equal(pl.need, 3); assert.deepEqual(pl.fixes.map(f => f.rubric_id), ["footwork"]); assert.deepEqual(pl.once.map(o => [o.rubric_id, o.points]), [["recovery", 2]]);
  assert.equal(pl.fixes[0].confidence, "medium"); assert.match(pl.fixes[0].confidence_reason, /smallest number of points/);
  assert.deepEqual(pl.fixes[0].evidence.map(e => e.n), [3, 4, 5]);
});
test("ranking: more points first, the more basic item wins a tie, at most three fixes", () => {
  const s = planned(8, i => [obs("near", "follow_through", "fault", 1, 2), obs("near", "ready_stance", "fault", 2, 3), i < 6 ? obs("near", "elbow", "fault", 3, 4) : obs("near", "balance", "good", 3, 4)]
    .concat(i < 4 ? [] : []));
  const pl = R.buildPlan(s, "near");
  assert.deepEqual(pl.fixes.map(f => f.rubric_id), ["ready_stance", "follow_through", "elbow"]);   // 8, 8 (tie: stance is more basic), 6
  assert.deepEqual(pl.fixes.map(f => f.rank), [1, 2, 3]); assert.equal(pl.fixes[0].confidence, "high");
  assert.deepEqual(pl.working.map(w => [w.rubric_id, w.points]), [["balance", 2]]);
  assert.equal(pl.notAssessed[0].points, 4);
});
test("two faults in one point count once; a mixed item lowers confidence; the plan is for one player", () => {
  const s = planned(6, i => i === 0 ? [obs("near", "balance", "fault", 1, 2), obs("near", "balance", "fault", 3, 4), obs("far", "recovery", "fault", 1, 2)]
    : i < 4 ? [obs("near", "balance", "fault", 1, 2), obs("far", "recovery", "fault", 1, 2)] : [obs("near", "balance", "good", 1, 2), obs("far", "recovery", "fault", 1, 2)]);
  const near = R.buildPlan(s, "near"), far = R.buildPlan(s, "far");
  assert.deepEqual(near.fixes.map(f => [f.rubric_id, f.points, f.evidence.length, f.goodPoints, f.confidence]), [["balance", 4, 5, 2, "medium"]]);
  assert.match(near.fixes[0].confidence_reason, /marked good in 2 other points/);
  assert.deepEqual(near.working, []);
  assert.deepEqual(far.fixes.map(f => [f.rubric_id, f.points]), [["recovery", 6]]);
  assert.equal(R.buildPlan(s, null).ok, false); assert.match(R.buildPlan(s, null).reason, /Choose which player/);
});
test("pasted responses are not counted, and loosely cut clips are reported", () => {
  const s = planned(3, () => [obs("near", "recovery", "fault", 1, 2)]);
  const p = C.addPoint(s, 300, 306); C.markSent(s, p.id, "neutral", "BASE"); C.importResponse(s, p.id, "Synthetic pasted text, long enough to pass the length filter. ".repeat(3));
  const q = C.addPoint(s, 320, 326); store(s, q, rawReview({ boundaries: { start: "uncertain", end: "between_points" }, observations: [] }));
  const pl = R.buildPlan(s, "near");
  assert.equal(pl.reviewed, 4); assert.equal(pl.pasted, 1); assert.equal(pl.loose, 1); assert.equal(pl.silent, 1);
  const empty = C.newSession(meta); assert.equal(R.buildPlan(empty, "near").ok, false);
});

// ---------------- frames ----------------
test("capture times: evenly spaced, inside the clip, within the frame budget", () => {
  const t = F.sampleTimes(100, 108, { fps: 4, maxFrames: 36 });
  assert.equal(t.frames, 33); assert.equal(t.rel[0], 0); assert.ok(t.rel[32] < 8 && t.rel[32] > 7.9); assert.equal(t.abs[0], 100);
  assert.ok(Math.abs(t.spacing - 0.24875) < 1e-9);
  assert.equal(F.sampleTimes(0, 1, { fps: 4 }).frames, 6);          // short clip still gets the minimum
  assert.equal(F.sampleTimes(0, 60, { fps: 4, maxFrames: 36 }).frames, 36);
  assert.throws(() => F.sampleTimes(5, 5), /no length/);
  assert.equal(F.stamp(3.254), "0:03.25"); assert.equal(F.stamp(75.5), "1:15.50");
});
test("sheet layout: fewest tiles per sheet that fits the image budget, about 1.2 megapixels a sheet, never upscaled", () => {
  const a = 16 / 9;
  assert.deepEqual([F.sheetLayout(6, 8, a).perSheet, F.sheetLayout(6, 8, a).sheets], [1, 6]);
  const l = F.sheetLayout(33, 8, a); assert.deepEqual([l.perSheet, l.cols, l.rows, l.sheets, l.frames], [6, 2, 3, 6, 33]);
  assert.ok(l.cols * l.tileW * l.rows * l.tileH <= F.SHEET_AREA * 1.01);
  const few = F.sheetLayout(33, 2, a); assert.deepEqual([few.perSheet, few.sheets, few.frames], [9, 2, 18]);   // budget wins over frame count
  const portrait = F.sheetLayout(12, 4, 9 / 16); assert.deepEqual([portrait.perSheet, portrait.cols, portrait.rows], [4, 2, 2]);
  assert.deepEqual([F.sheetLayout(12, 2, 9 / 16).cols, F.sheetLayout(12, 2, 9 / 16).rows], [3, 2]);
  assert.equal(F.sheetLayout(4, 8, a, 640).tileW, 640);
  const pl = F.plan(10, 18, { detail: 4, maxImages: 5, aspect: a, srcW: 1920 });
  assert.equal(pl.times.frames, 33); assert.equal(pl.layout.sheets, 4); assert.equal(pl.layout.perSheet, 9);
  assert.equal(F.plan(10, 18, { detail: 8, maxImages: 3, aspect: a }).times.frames, 27);   // 3 images x 9 tiles
});

// ---------------- motion ----------------
const series = (blocks, step) => { const out = []; let t = 0; for (const [len, m] of blocks) for (let i = 0; i < Math.round(len / step); i++) { t += step; out.push({ t: Math.round(t * 100) / 100, m }); } return out; };
test("moving fraction and grey conversion", () => {
  const a = new Uint8Array([0, 0, 100, 200]), b = new Uint8Array([10, 30, 100, 150]);
  assert.equal(M.movingFraction(a, b), 0.5);
  assert.deepEqual([...M.gray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))], [255, 0]);
});
test("active stretches become candidate points with a lead-in; idle video gives none", () => {
  const s = series([[5, 0.001], [6, 0.03], [7, 0.001], [7, 0.04], [5, 0.001]], 0.25);
  const seg = M.segment(s, { duration: 30 });
  assert.equal(seg.length, 2);
  assert.ok(Math.abs(seg[0].start - 3.5) < 0.3 && Math.abs(seg[0].end - 11.5) < 0.3, JSON.stringify(seg[0]));
  assert.ok(Math.abs(seg[1].start - 16.5) < 0.3 && Math.abs(seg[1].end - 25.5) < 0.3, JSON.stringify(seg[1]));
  assert.ok(!seg[0].long);
  assert.deepEqual(M.segment(series([[30, 0.0005]], 0.25), { duration: 30 }), []);
  assert.deepEqual(M.segment([], { duration: 30 }), []);
});
test("short blips are ignored, brief pauses are bridged, long stretches are marked", () => {
  const blip = M.segment(series([[5, 0.001], [0.5, 0.05], [5, 0.001], [4, 0.03], [3, 0.001]], 0.25), { duration: 17.5 });
  assert.equal(blip.length, 1); assert.ok(blip[0].start > 8);
  const bridged = M.segment(series([[4, 0.001], [3, 0.03], [0.75, 0.001], [3, 0.03], [4, 0.001]], 0.25), { duration: 14.75 });
  assert.equal(bridged.length, 1);
  const long = M.segment(series([[3, 0.001], [40, 0.03], [3, 0.001]], 0.5), { duration: 46 });
  assert.equal(long.length, 1); assert.ok(long[0].long);
  // candidates never overlap, even when the lead-in would reach back into the one before
  const close = M.segment(series([[2, 0.001], [3, 0.03], [1.5, 0.001], [3, 0.03], [2, 0.001]], 0.25), { duration: 11.5, mergeGap: 0.5 });
  assert.equal(close.length, 2); assert.ok(close[1].start >= close[0].end);
});
test("sensitivity moves the threshold between the video's own quiet and busy levels", () => {
  const v = series([[20, 0.002], [10, 0.012], [10, 0.04]], 0.25).map(x => x.m);
  const lo = M.pickThreshold(v, "low").thr, no = M.pickThreshold(v, "normal").thr, hi = M.pickThreshold(v, "high").thr;
  assert.ok(hi < no && no < lo); assert.ok(hi >= M.ABS_MIN && lo <= M.ABS_MAX);
});

// ---------------- providers ----------------
const fakeFetch = (status, json, seen) => async (url, init) => { if (seen) seen.push({ url, init }); return { status, json: async () => json }; };
test("request shapes follow each provider's documented form; the key travels in a header, never in the address", () => {
  const key = "TEST-KEY-NOT-REAL";
  const a = P.buildRequest("anthropic", { baseUrl: "https://api.anthropic.com/", model: "m1", key }, "PROMPT", ["AAA", "BBB"]);
  assert.equal(a.url, "https://api.anthropic.com/v1/messages");
  assert.equal(a.headers["x-api-key"], key); assert.equal(a.headers["anthropic-version"], "2023-06-01"); assert.equal(a.headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.deepEqual(a.body.messages[0].content.map(c => c.type), ["image", "image", "text"]);
  assert.deepEqual(a.body.messages[0].content[0].source, { type: "base64", media_type: "image/jpeg", data: "AAA" });
  assert.ok(a.body.max_tokens > 0);
  const g = P.buildRequest("gemini", { baseUrl: "https://generativelanguage.googleapis.com", model: "gemini-flash-latest", key }, "PROMPT", ["AAA"]);
  assert.equal(g.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent");
  assert.equal(g.headers["x-goog-api-key"], key);
  assert.deepEqual(g.body.contents[0].parts, [{ inline_data: { mime_type: "image/jpeg", data: "AAA" } }, { text: "PROMPT" }]);
  const o = P.buildRequest("openai", { baseUrl: "http://localhost:11434/v1", model: "local-vision", key: "" }, "PROMPT", ["AAA"]);
  assert.equal(o.url, "http://localhost:11434/v1/chat/completions"); assert.ok(!("authorization" in o.headers));
  assert.deepEqual(o.body.messages[0].content[1], { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAA" } });
  for (const r of [a, g, o]) assert.ok(!r.url.includes(key));
  assert.equal(P.buildRequest("openai", { baseUrl: "https://example.test/v1", model: "x", key }, "P", []).headers.authorization, "Bearer " + key);
});
test("settings are refused before anything is sent when they are incomplete or unsafe", () => {
  const bad = (id, cfg, re) => assert.throws(() => P.buildRequest(id, cfg, "P", []), re);
  bad("anthropic", { baseUrl: "https://api.anthropic.com", model: "m", key: "" }, /Enter your API key/);
  bad("anthropic", { baseUrl: "https://api.anthropic.com", model: " ", key: "k" }, /Enter a model name/);
  bad("openai", { baseUrl: "", model: "m", key: "" }, /base address/);
  bad("openai", { baseUrl: "http://example.test/v1", model: "m", key: "k" }, /must start with https/);   // no key over plain http to another machine
  bad("openai", { baseUrl: "ftp://x", model: "m", key: "" }, /must start with https/);
  bad("nope", { baseUrl: "https://x.test", model: "m", key: "k" }, /Unknown provider/);
  assert.equal(P.checkBase("http://127.0.0.1:8080/v1/"), "http://127.0.0.1:8080/v1");
});
test("replies are read per provider; errors say what happened without echoing the key", async () => {
  assert.deepEqual(P.readResult("anthropic", 200, { model: "m1", stop_reason: "end_turn", content: [{ type: "text", text: "A" }, { type: "text", text: "B" }] }), { text: "AB", truncated: false, model: "m1" });
  assert.equal(P.readResult("anthropic", 200, { stop_reason: "max_tokens", content: [{ type: "text", text: "A" }] }).truncated, true);
  assert.deepEqual(P.readResult("gemini", 200, { modelVersion: "g1", candidates: [{ finishReason: "STOP", content: { parts: [{ text: "hidden", thought: true }, { text: "A" }] } }] }), { text: "A", truncated: false, model: "g1" });
  assert.equal(P.readResult("openai", 200, { model: "o1", choices: [{ finish_reason: "length", message: { content: [{ type: "text", text: "A" }] } }] }).truncated, true);
  const err = (id, status, j, re, stop) => assert.throws(() => P.readResult(id, status, j), e => re.test(e.message) && e.stop === stop);
  err("anthropic", 401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, /refused the key \(401\): invalid x-api-key/, true);
  err("gemini", 429, { error: { code: 429, message: "quota", status: "RESOURCE_EXHAUSTED" } }, /too many requests or no quota left \(429\): quota/, true);
  err("openai", 404, { error: "model not found" }, /did not find that model or address \(404\): model not found/, true);
  err("anthropic", 400, null, /returned an error \(400\): no reason given/, false);
  err("gemini", 200, { promptFeedback: { blockReason: "SAFETY" } }, /blocked the request \(SAFETY\)/, false);
  err("openai", 200, { choices: [{ message: { content: "  " } }] }, /empty answer/, false);
  err("anthropic", 200, { stop_reason: "refusal", content: [] }, /declined/, false);
  const seen = [];
  const out = await P.call("anthropic", { baseUrl: "https://api.anthropic.com", model: "m1", key: "TEST-KEY-NOT-REAL" }, "P", ["AAA"], { fetch: fakeFetch(200, { content: [{ type: "text", text: "ok" }] }, seen) });
  assert.deepEqual(out, { text: "ok", truncated: false, model: "m1" }); assert.equal(seen[0].init.method, "POST"); assert.equal(JSON.parse(seen[0].init.body).model, "m1");
  await assert.rejects(P.call("gemini", { baseUrl: "https://generativelanguage.googleapis.com", model: "g", key: "TEST-KEY-NOT-REAL" }, "P", [], { fetch: async () => { throw new TypeError("Failed to fetch"); } }),
    e => /Could not reach generativelanguage\.googleapis\.com/.test(e.message) && !/TEST-KEY/.test(e.message) && e.code === "network");
  await assert.rejects(P.call("gemini", { baseUrl: "https://generativelanguage.googleapis.com", model: "g", key: "k" }, "P", [], { fetch: async () => { const e = new Error("x"); e.name = "AbortError"; throw e; } }), e => e.code === "cancelled");
});
test("model lists are read per provider", async () => {
  assert.deepEqual(P.readModels("gemini", { models: [{ name: "models/gemini-a", supportedGenerationMethods: ["generateContent"] }, { name: "models/embed-b", supportedGenerationMethods: ["embedContent"] }] }), ["gemini-a"]);
  assert.deepEqual(P.readModels("anthropic", { data: [{ id: "claude-a" }, { id: "claude-b" }] }), ["claude-a", "claude-b"]);
  const seen = [];
  assert.deepEqual(await P.listModels("openai", { baseUrl: "http://localhost:1234/v1", key: "" }, { fetch: fakeFetch(200, { data: [{ id: "local" }] }, seen) }), ["local"]);
  assert.equal(seen[0].url, "http://localhost:1234/v1/models"); assert.equal(seen[0].init.method, "GET");
  await assert.rejects(P.listModels("anthropic", { baseUrl: "https://api.anthropic.com", key: "bad" }, { fetch: fakeFetch(401, { error: { message: "invalid x-api-key" } }) }), /refused the key/);
});
test("Claude through the page host: found only when it can take images; errors mapped to plain words", async () => {
  assert.equal(await P.detectBuiltin({}), null);
  assert.equal(await P.detectBuiltin({ claude: { use: async () => null } }), null);
  const sample = Object.assign(async (input, opts) => ({ text: "T:" + input + ":" + opts.images.length + ":" + ("cache" in opts ? opts.cache : "default"), truncated: false, modelTierApplied: "default" }),
    { limits: async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxInputBytes: 2e7, mediaTypes: ["image/jpeg"] } }) });
  const found = await P.detectBuiltin({ claude: { use: async n => n === "sample" ? sample : null } });
  assert.equal(found.images.maxCount, 5);
  assert.deepEqual(await P.callBuiltin(found.sample, "P", ["b1", "b2"], {}), { text: "T:P:2:default", truncated: false, model: "Claude default tier" });
  assert.equal((await P.callBuiltin(found.sample, "P", ["b1"], { fresh: true })).text, "T:P:1:false");
  const textOnly = await P.detectBuiltin({ claude: { use: async () => Object.assign(async () => ({}), { limits: async () => ({ maxPromptBytes: 1 }) }) } });
  assert.equal(textOnly.images, null);
  const rejecting = code => async () => { throw { code, message: "dev text", reason: code === "rate_limited" ? "usage_limit" : undefined }; };
  await assert.rejects(P.callBuiltin(rejecting("not_granted"), "P", [], {}), e => /was not allowed/.test(e.message) && e.stop === true && e.code === "not_granted");
  await assert.rejects(P.callBuiltin(rejecting("rate_limited"), "P", [], {}), e => /usage limit/.test(e.message) && e.stop === true);
  await assert.rejects(P.callBuiltin(rejecting("refused"), "P", [], {}), e => /declined/.test(e.message) && e.stop === false);
  await assert.rejects(P.callBuiltin(rejecting("something_new"), "P", [], {}), e => /could not answer \(something_new\)/.test(e.message));
});
test("settings: defaults per provider, tolerant load, never part of a session file", () => {
  const mem = { v: null, getItem() { return this.v; }, setItem(k, x) { this.v = x; } };
  let st = P.loadSettings(mem);
  assert.equal(st.provider, ""); assert.equal(st.cfg.anthropic.baseUrl, "https://api.anthropic.com"); assert.equal(st.cfg.gemini.model, "gemini-flash-latest"); assert.equal(st.cfg.openai.baseUrl, "");
  assert.equal(st.remember, false);
  st.provider = "gemini"; st.cfg.gemini.key = "TEST-KEY-NOT-REAL"; st.cfg.gemini.model = "m-1"; assert.ok(P.saveSettings(mem, st));
  assert.ok(!/TEST-KEY/.test(mem.v), "without remember the key is not written to storage");
  assert.equal(st.cfg.gemini.key, "TEST-KEY-NOT-REAL", "the in-memory settings keep the key");
  st = P.loadSettings(mem); assert.equal(st.provider, "gemini"); assert.equal(st.cfg.gemini.model, "m-1"); assert.equal(st.cfg.gemini.key, "");
  st.cfg.gemini.key = "TEST-KEY-NOT-REAL"; st.remember = true; assert.ok(P.saveSettings(mem, st));
  st = P.loadSettings(mem); assert.equal(st.remember, true); assert.equal(st.cfg.gemini.key, "TEST-KEY-NOT-REAL");
  st.remember = false; assert.ok(P.saveSettings(mem, st)); assert.ok(!/TEST-KEY/.test(mem.v), "unticking remember removes the stored key");
  mem.v = JSON.stringify({ provider: "gemini", cfg: { gemini: { key: "OLD-KEY" } } }); assert.equal(P.loadSettings(mem).cfg.gemini.key, "", "a key stored before this change is not loaded");
  mem.v = "{broken"; assert.equal(P.loadSettings(mem).provider, "");
  mem.v = JSON.stringify({ provider: "evil", cfg: { anthropic: { key: 5 } } }); st = P.loadSettings(mem); assert.equal(st.provider, ""); assert.equal(st.cfg.anthropic.key, "");
  assert.equal(P.saveSettings({ setItem() { throw new Error("full"); } }, st), false);
  const s = C.newSession(meta); const a = C.addPoint(s, 5, 11); store(s, a, rawReview());
  assert.ok(!/TEST-KEY/.test(C.exportSession(s)));
});

// ---------------- report ----------------
test("report: plan, evidence times in both clocks, every point, and the unverified notice", () => {
  const s = planned(6, i => i < 4 ? [obs("near", "recovery", "fault", 1, 2)] : [obs("near", "balance", "good", 1, 2)]);
  C.setProfile(s, "hand", "left");
  const failed = C.addPoint(s, 300, 306); C.recordModelFailure(s, failed.id, { error: "Synthetic failure", run: run(), promptText: "P" });
  const pasted = C.addPoint(s, 320, 326); C.markSent(s, pasted.id, "side", "BASE"); C.importResponse(s, pasted.id, "Synthetic pasted text, long enough to pass the length filter. ".repeat(3));
  C.addSuggested(s, [{ start: 400, end: 410 }]); C.addPoint(s, 500, 506);
  s.practice = C.newPracticeCard("Back in ready stance"); C.setPracticeMark(s, s.points[0].id, "met");
  const md = REP.markdown(s, { now: "2026-11-28T08:30:00.000Z" });
  assert.match(md, /^# Ping pong point review: m\.mp4\n\n2026-11-28 08:30 UTC · 10 points marked · 6 reviewed by a model · near player \(left-handed\)/);
  assert.match(md, /No coach has checked them/);
  assert.match(md, /## Practice plan for the near player/);
  assert.match(md, /### 1\. Recovery \(seen in 4 of 6 points\)/);
  assert.match(md, /- Drill: Hit and reset\. .* 3 sets of 20 balls\. \(A generic drill for this item, not chosen from your footage\.\)/);
  assert.match(md, /  - Point 1 at 0:01\.00–0:02\.00 in the clip \(0:11\.00 in the video\): Synthetic: stands upright/);
  assert.match(md, /### Working well\n\n- Balance: marked good in 2 points/);
  assert.match(md, /1 pasted response is not counted in the plan/);
  assert.match(md, /## Practice card\n\nCue: Back in ready stance/);
  assert.match(md, /### Point 1 · 0:10\.00–0:16\.00 · model review\n\nSource: test provider, test-model, prompt frames-v1, 24 frames about 0\.25 s apart/);
  assert.match(md, /Practice score: Met cue\./);
  assert.match(md, /· failed\n\nNo review exists for this point\. Reason recorded: Synthetic failure/);
  assert.match(md, /· pasted response \(unverified\)/);
  assert.match(md, /suggested from motion, bounds not confirmed/);
  assert.match(md, /· not reviewed/);
  assert.ok(!/\n{3,}/.test(md));
  // no player selected: the plan section says why there is no plan, pasted side responses abstain
  C.setPlayer(s, null);
  const none = REP.markdown(s, { now: "2026-11-28T08:30:00.000Z" });
  assert.match(none, /## Practice plan\n\nChoose which player you are/); assert.match(none, /Not shown: No player selected\./);
});
