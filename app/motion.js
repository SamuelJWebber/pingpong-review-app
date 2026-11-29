// Point suggestions from motion: scan the video for stretches where something
// is moving and offer them as CANDIDATE points. No network.
//
// What the measurements behind this support (docs/video-first-mvp.md): the
// share of moving pixels separates activity from idle strongly on the two
// clips that were hand-labelled. It does NOT separate a rally from walking or
// picking up the ball. So a suggestion is "something happened here", it often
// runs past the end of the point, and it is never treated as a verified clip:
// the app makes the user confirm or trim each one before a model sees it.
// The thresholds below are starting values. They have not been tuned on real
// match footage.
(function (root) {
  const DIFF_THR = 25;     // 0-255 change in brightness that counts as a moving pixel (same as ppperf.observe)
  const ABS_MIN = 0.004;   // below this share of moving pixels nothing is treated as activity
  const ABS_MAX = 0.05;
  const SENS = { low: 0.4, normal: 0.25, high: 0.15 };

  function gray(rgba) {
    const n = rgba.length >> 2, g = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return g;
  }
  function movingFraction(a, b, thr) {
    thr = thr == null ? DIFF_THR : thr;
    let c = 0; const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) { const d = a[i] - b[i]; if (d > thr || d < -thr) c++; }
    return n ? c / n : 0;
  }
  function percentile(sorted, q) {
    if (!sorted.length) return 0;
    const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  // The activity threshold for one video: a point between its own quiet level
  // and its own busy level, kept inside absolute limits.
  function pickThreshold(values, sensitivity) {
    const v = values.slice().sort((a, b) => a - b);
    const lo = percentile(v, 0.2), hi = percentile(v, 0.9);
    const k = SENS[sensitivity] == null ? SENS.normal : SENS[sensitivity];
    // When most of the video is busy its 20th percentile is busy too and there
    // is no quiet level to measure from. Then take a fraction of the busy level.
    const base = hi - lo < hi * 0.5 ? hi * k : lo + (hi - lo) * k;
    return { lo, hi, thr: Math.min(ABS_MAX, Math.max(ABS_MIN, base)) };
  }
  // samples: [{ t, m }] in time order (m = share of moving pixels since the
  // previous sample). Returns [{ start, end, peak, long }].
  function segment(samples, o) {
    o = o || {};
    const duration = o.duration, mergeGap = o.mergeGap == null ? 1.2 : o.mergeGap, minLen = o.minLen == null ? 1.5 : o.minLen;
    const lead = o.lead == null ? 1.5 : o.lead, tail = o.tail == null ? 0.5 : o.tail, longLen = o.longLen || 25;
    if (!samples.length || !(duration > 0)) return [];
    const th = pickThreshold(samples.map(s => s.m), o.sensitivity);
    if (th.hi < ABS_MIN) return [];
    const runs = []; let cur = null, prevT = samples[0].t;
    for (const s of samples) {
      if (s.m > th.thr) {
        if (cur && s.t - cur.end <= mergeGap) { cur.end = s.t; cur.peak = Math.max(cur.peak, s.m); }
        else { if (cur) runs.push(cur); cur = { start: Math.min(s.t, prevT), end: s.t, peak: s.m }; }
      }
      prevT = s.t;
    }
    if (cur) runs.push(cur);
    const out = [];
    for (const r of runs) {
      if (r.end - r.start < minLen) continue;
      let start = Math.max(0, r.start - lead), end = Math.min(duration, r.end + tail);
      const prev = out[out.length - 1];
      if (prev && start < prev.end + 0.1) start = Math.min(r.start, prev.end + 0.1);
      if (end - start < 1) continue;
      out.push({ start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100, peak: Math.round(r.peak * 1e4) / 1e4, long: end - start > longLen });
    }
    return out;
  }

  // ---------------- browser only ----------------
  // Plays `video` muted at high speed and samples it into a small canvas.
  // o: { interval (s of video between samples), rate, width, signal, onProgress(fraction) }
  // Returns { samples, rate, stalled }. The player is put back where it was.
  async function scan(video, o) {
    o = o || {};
    const doc = root.document, dur = video.duration, interval = o.interval || 0.25;
    if (!isFinite(dur) || !video.videoWidth) throw new Error("Choose a video first.");
    const w = o.width || 96, h = Math.max(8, Math.round(w * video.videoHeight / video.videoWidth));
    const canvas = doc.createElement("canvas"); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const was = { t: video.currentTime, rate: video.playbackRate, muted: video.muted };
    const samples = []; let prev = null, lastT = -1e9, stalled = false;
    const seek = t => new Promise(res => { let done = false; const go = () => { if (!done) { done = true; video.removeEventListener("seeked", go); res(); } }; video.addEventListener("seeked", go); setTimeout(go, 4000); video.currentTime = t; });
    video.pause(); video.muted = true;
    await seek(0);
    try { video.playbackRate = o.rate || 16; } catch (e) { try { video.playbackRate = 4; } catch (e2) { /* keep the current rate */ } }
    const rate = video.playbackRate;
    try {
      await video.play();
      await new Promise((resolve, reject) => {
        let lastMove = Date.now(), lastSeen = -1;
        const tick = () => {
          if (o.signal && o.signal.aborted) { const e = new Error("Cancelled."); e.code = "cancelled"; return reject(e); }
          const t = video.currentTime;
          if (t !== lastSeen) { lastSeen = t; lastMove = Date.now(); }
          if (t - lastT >= interval) {
            ctx.drawImage(video, 0, 0, w, h);
            const g = gray(ctx.getImageData(0, 0, w, h).data);
            if (prev) samples.push({ t: Math.round(t * 100) / 100, m: movingFraction(prev, g) });
            prev = g; lastT = t;
            if (o.onProgress) o.onProgress(Math.min(1, t / dur));
          }
          if (video.ended || t >= dur - 0.06) return resolve();
          if (Date.now() - lastMove > 6000) { stalled = true; return resolve(); }
          if (video.paused) video.play().catch(() => {});
          setTimeout(tick, 15);
        };
        tick();
      });
    } finally {
      video.pause();
      try { video.playbackRate = was.rate; } catch (e) { /* ignore */ }
      video.muted = was.muted;
      await seek(Math.min(was.t, Math.max(0, dur - 0.05)));
    }
    return { samples, rate, stalled };
  }

  const api = { DIFF_THR, ABS_MIN, ABS_MAX, gray, movingFraction, percentile, pickThreshold, segment, scan };
  if (typeof module !== "undefined") module.exports = api; else root.PPMotion = api;
})(this);
