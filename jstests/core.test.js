const test = require("node:test"), assert = require("node:assert");
const C = require("../app/core.js");
const B = "BASE PROMPT.";
const meta = { name: "m.mp4", size: 10, lastModified: 1, duration: 60 };
const mk = () => C.newSession(meta);
test("bounds validation", () => {
  const s = mk();
  assert.throws(() => C.addPoint(s, 5, 5.5), /at least/);
  assert.throws(() => C.addPoint(s, 50, 70), /outside/);
  assert.throws(() => C.addPoint(s, NaN, 5), /both be set/);
  C.addPoint(s, 5, 10);
  assert.throws(() => C.addPoint(s, 5, 10), /Same bounds/);
  assert.match(C.validateBounds(s.points, 8, 14, 60).warn, /Overlaps point 1/);
});
test("points sorted, ids stable", () => {
  const s = mk(); C.addPoint(s, 20, 25); C.addPoint(s, 5, 10);
  assert.deepEqual(s.points.map(p => p.n), [2, 1]);
});
test("cannot send without player; response needs sent first", () => {
  const s = mk(); const p = C.addPoint(s, 5, 10);
  assert.throws(() => C.markSent(s, p.id, "side", B), /Select near or far/);
  C.markSent(s, p.id, "neutral", B); assert.equal(p.analysisPlayer, null); C.resetPoint(s, p.id);
  C.setPlayer(s, "near");
  assert.throws(() => C.importResponse(s, p.id, "x".repeat(200)), /sent first/);
  C.markSent(s, p.id, "side", B); assert.equal(p.status, "awaiting");
});
test("failure needs text, no response retained", () => {
  const s = mk(); C.setPlayer(s, "near"); const p = C.addPoint(s, 5, 10);
  assert.throws(() => C.markFailed(s, p.id, "x"), /awaiting/);
  C.markSent(s, p.id, "side", B);
  assert.throws(() => C.markFailed(s, p.id, "  "), /Describe/);
  C.markFailed(s, p.id, "Gemini: generic error");
  assert.equal(p.status, "failed"); assert.equal(p.response, null);
  assert.equal(C.reviewFor(s, p).kind, "none");
});
test("import hygiene and unverified label", () => {
  const s = mk(); C.setPlayer(s, "near"); const p = C.addPoint(s, 5, 10); C.markSent(s, p.id, "side", B);
  assert.throws(() => C.importResponse(s, p.id, "short"), /too short/);
  assert.throws(() => C.importResponse(s, p.id, "Something went wrong. " + "a".repeat(100)), /provider error/);
  C.importResponse(s, p.id, "At 0:02 the near player serves. ".repeat(5));
  assert.equal(p.status, "completed"); assert.match(p.source, /UNVERIFIED/);
});
test("neutral prompt response is clip-level, never player-specific", () => {
  const s = mk(); const p = C.addPoint(s, 5, 10); C.markSent(s, p.id, "neutral", B);
  assert.equal(p.promptText, B);
  C.importResponse(s, p.id, "The near player serves and wins. ".repeat(5));
  C.setPlayer(s, "far"); let r = C.reviewFor(s, p);
  assert.equal(r.kind, "review"); assert.equal(r.scope, "clip"); assert.match(r.note, /NOT advice for the far player/);
  C.setPlayer(s, null); assert.equal(C.reviewFor(s, p).scope, "clip");
});
test("side prompt names the side explicitly and stores exact text", () => {
  const s = mk(); C.setPlayer(s, "far"); const p = C.addPoint(s, 5, 10); C.markSent(s, p.id, "side", B);
  assert.match(p.promptText, /farthest from the camera/); assert.ok(p.promptText.startsWith(B)); assert.equal(p.analysisPlayer, "far");
  assert.throws(() => C.buildPrompt(B, "weird", "far"), /mode/);
});
test("player switch abstains, switch back restores", () => {
  const s = mk(); C.setPlayer(s, "near"); const p = C.addPoint(s, 5, 10); C.markSent(s, p.id, "side", B);
  C.importResponse(s, p.id, "At 0:02 the near player serves. ".repeat(5));
  assert.equal(C.reviewFor(s, p).kind, "review");
  C.setPlayer(s, "far"); const r = C.reviewFor(s, p);
  assert.equal(r.kind, "abstain"); assert.ok(!("text" in r));
  C.setPlayer(s, null); assert.equal(C.reviewFor(s, p).kind, "abstain");
  C.setPlayer(s, "near"); assert.equal(C.reviewFor(s, p).kind, "review");
});
test("editing bounds discards bound result", () => {
  const s = mk(); C.setPlayer(s, "near"); const p = C.addPoint(s, 5, 10); C.markSent(s, p.id, "side", B);
  C.importResponse(s, p.id, "At 0:02 the near player serves. ".repeat(5));
  const r = C.editBounds(s, p.id, 5, 12);
  assert.ok(r.discarded); assert.equal(p.status, "draft"); assert.equal(p.response, null);
  assert.equal(C.reviewFor(s, p).kind, "none");
  const same = C.editBounds(s, p.id, 5, 12); assert.ok(!same.discarded);
});
test("one point's result never lands on another", () => {
  const s = mk(); C.setPlayer(s, "near"); const a = C.addPoint(s, 5, 10), b = C.addPoint(s, 20, 25);
  C.markSent(s, a.id, "side", B); C.markSent(s, b.id, "side", B);
  C.importResponse(s, a.id, "Point A review text, long enough to pass the length filter. ".repeat(3));
  assert.equal(b.status, "awaiting"); assert.equal(b.response, null);
});
test("timestamps and seek", () => {
  const t = C.parseTimestamps("at 0:03 and 1:05.5 and 12:99 nope");
  assert.deepEqual(t.map(x => x.seconds), [3, 65.5]);
  const p = { start: 100, end: 108 };
  assert.equal(C.seekTarget(p, 3).abs, 103); assert.equal(C.seekTarget(p, 30).ok, false);
});
test("load rejects corrupt / inconsistent saves", () => {
  assert.ok(C.load("{bad").warning);
  const s = mk(); const p = C.addPoint(s, 5, 10); p.response = "x";
  assert.ok(C.load(JSON.stringify(s)).warning);
  p.response = null; assert.ok(C.load(JSON.stringify(s)).session);
});

const full = () => { const s = mk(); C.setPlayer(s, "near");
  const a = C.addPoint(s, 5, 10), b = C.addPoint(s, 20, 26), c = C.addPoint(s, 30, 36), d = C.addPoint(s, 40, 46);
  C.markSent(s, a.id, "side", B); C.importResponse(s, a.id, "At 0:02 near player serves. ".repeat(6));
  C.markSent(s, b.id, "neutral", B); C.markFailed(s, b.id, "generic error");
  C.markSent(s, c.id, "neutral", B); return s; };
test("session export/import roundtrip preserves everything", () => {
  const s = full(); const raw = C.exportSession(s);
  const t = C.importSession(raw, meta);
  assert.deepEqual(t.points, s.points); assert.equal(t.player, "near"); assert.equal(t.nextN, s.nextN);
  assert.deepEqual(t.points.map(p => p.status), ["completed", "failed", "awaiting", "draft"]);
  assert.match(t.points[0].source, /UNVERIFIED/);
  assert.equal(C.reviewFor(t, t.points[0]).kind, "review");
});
test("import is bound to the file", () => {
  const raw = C.exportSession(full());
  assert.throws(() => C.importSession(raw, { ...meta, size: 11 }), /different file/);
  assert.throws(() => C.importSession(raw, { ...meta, name: "o.mp4" }), /name differs/);
  assert.throws(() => C.importSession(raw, { ...meta, duration: 90 }), /duration differs/);
  assert.ok(C.importSession(raw, { ...meta, lastModified: 999 }));
});
test("strict schema rejects tampering", () => {
  const mut = f => { const o = JSON.parse(C.exportSession(full())); f(o); return JSON.stringify(o); };
  const rej = (f, re) => assert.throws(() => C.importSession(mut(f), meta), re);
  assert.throws(() => C.importSession("nope", meta), /valid JSON/);
  rej(o => { o.schema = "x"; }, /not a pp-session/);
  rej(o => { o.extra = 1; }, /unknown field/);
  rej(o => { o.points[0].extra = 1; }, /unknown point field/);
  rej(o => { delete o.points[0].end; }, /missing end/);
  rej(o => { o.points[0].end = 99999; }, /bounds invalid/);
  rej(o => { o.points[0].start = "5"; }, /not numbers/);
  rej(o => { o.points[1].id = o.points[0].id; }, /duplicate/);
  rej(o => { o.points[0].source = "VERIFIED by coach"; }, /UNVERIFIED label/);
  rej(o => { o.points[3].response = "x".repeat(100); }, /draft point carries/);
  rej(o => { o.points[1].error = ""; }, /failed point inconsistent/);
  rej(o => { o.points[2].response = "x".repeat(100); }, /response on non-completed/);
  rej(o => { o.player = "left"; }, /bad player/);
  rej(o => { o.nextN = 2; }, /numbering/);
});

test("drafts persist per point, are not exported, clear on use", () => {
  const s = mk(); C.setPlayer(s, "near"); const a = C.addPoint(s, 5, 10), b = C.addPoint(s, 20, 26);
  C.markSent(s, a.id, "neutral", B); C.markSent(s, b.id, "neutral", B);
  C.setDraft(s, a.id, "resp", "half pasted"); C.setDraft(s, b.id, "fail", "stalled");
  assert.equal(C.getDraft(s, a.id, "resp"), "half pasted"); assert.equal(C.getDraft(s, b.id, "resp"), "");
  assert.ok(!C.exportSession(s).includes("half pasted"));
  assert.ok(C.load(JSON.stringify(s)).session);
  C.importResponse(s, a.id, "At 0:02 near player serves. ".repeat(6)); assert.equal(C.getDraft(s, a.id, "resp"), "");
  C.setDraft(s, b.id, "resp", ""); assert.equal(C.getDraft(s, b.id, "resp"), "");
  C.deletePoint(s, b.id); assert.equal(C.getDraft(s, b.id, "fail"), "");
});
test("lossOf describes what an action discards", () => {
  const s = mk(); C.setPlayer(s, "near"); const a = C.addPoint(s, 5, 10);
  assert.equal(C.lossOf(s, a.id, "reset"), "");
  assert.match(C.lossOf(s, a.id, "delete"), /the point itself/);
  C.markSent(s, a.id, "neutral", B); assert.match(C.lossOf(s, a.id, "reset"), /awaiting state/);
  C.setDraft(s, a.id, "resp", "x"); assert.match(C.lossOf(s, a.id, "reset"), /unsent text/);
  C.importResponse(s, a.id, "At 0:02 near player serves. ".repeat(6)); assert.match(C.lossOf(s, a.id, "edit"), /pasted response/);
});

test("changed bounds and reset clear stale unsent drafts", () => {
  const s = mk(); const a = C.addPoint(s, 5, 12);
  C.markSent(s, a.id, "neutral", B); C.setDraft(s, a.id, "resp", "old");
  C.editBounds(s, a.id, 6, 12); assert.equal(C.getDraft(s, a.id, "resp"), "");
  C.markSent(s, a.id, "neutral", B); C.setDraft(s, a.id, "resp", "old2");
  C.resetPoint(s, a.id); assert.equal(C.getDraft(s, a.id, "resp"), "");
});
