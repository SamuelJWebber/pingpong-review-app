// Still frames for a model: which moments of a point to capture, how to pack
// them into time-stamped contact sheets, and (in a browser) the capture itself.
// The model never receives video. It receives a few JPEG sheets, and each frame
// on a sheet carries its time from the start of the clip, so a claim can be
// checked against the same frame. No network.
(function (root) {
  const TILE_CHOICES = [1, 2, 4, 6, 9];
  const SHEET_AREA = 1.2e6;   // pixels per sheet; hosted Claude downsizes to about this anyway
  const END_GUARD = 0.04;     // do not seek to the exact last instant of a clip
  const IMAGE_CAP = 8;        // most images per review, whatever the connection allows
  const SEEK_WAIT = 20000;    // ms before a seek that is still running is given up on

  const stamp = t => { const c = Math.round(Math.max(0, t) * 100); return Math.floor(c / 6000) + ":" + ((c % 6000) / 100).toFixed(2).padStart(5, "0"); };

  // Evenly spaced capture times across [start, end]. Returns absolute times (in
  // the source video), times relative to the clip start, and the spacing.
  function sampleTimes(start, end, o) {
    o = o || {};
    const fps = o.fps || 4, minFrames = o.minFrames || 6, maxFrames = Math.max(minFrames, o.maxFrames || 36);
    const dur = end - start;
    if (!(dur > 0)) throw new Error("clip has no length");
    const n = Math.max(minFrames, Math.min(maxFrames, Math.round(dur * fps) + 1));
    const span = Math.max(0, dur - END_GUARD), rel = [];
    for (let i = 0; i < n; i++) rel.push(Math.round((span * i / (n - 1)) * 100) / 100);
    return { rel, abs: rel.map(t => start + t), spacing: span / (n - 1), frames: n, duration: dur };
  }

  // Pack `frames` tiles into at most `maxImages` sheets, using the fewest tiles
  // per sheet that fits so each frame stays as large as possible.
  // aspect = frame width / height. srcW caps tile width (never upscale).
  function sheetLayout(frames, maxImages, aspect, srcW) {
    if (!(frames > 0) || !(maxImages > 0) || !(aspect > 0)) throw new Error("bad layout input");
    let per = TILE_CHOICES.find(p => Math.ceil(frames / p) <= maxImages);
    let used = frames;
    if (!per) { per = TILE_CHOICES[TILE_CHOICES.length - 1]; used = per * maxImages; }
    const wide = aspect >= 1;
    const grid = { 1: [1, 1], 2: wide ? [1, 2] : [2, 1], 4: [2, 2], 6: wide ? [2, 3] : [3, 2], 9: [3, 3] }[per];
    const cols = grid[0], rows = grid[1];
    let tileW = Math.sqrt(SHEET_AREA * aspect / (cols * rows));
    if (srcW) tileW = Math.min(tileW, srcW);
    tileW = Math.max(16, Math.floor(tileW / 2) * 2);
    const tileH = Math.max(16, Math.round(tileW / aspect / 2) * 2);
    return { frames: used, perSheet: per, cols, rows, tileW, tileH, sheets: Math.ceil(used / per) };
  }

  // How many frames to take for a clip given the image budget, then the layout.
  // Returns { times, layout }. `detail` is frames per second asked for.
  function plan(start, end, o) {
    const maxImages = Math.max(1, Math.min(o.maxImages || IMAGE_CAP, o.imageCap || IMAGE_CAP));
    const times = sampleTimes(start, end, { fps: o.detail || 4, maxFrames: Math.min(maxImages * 9, o.maxFrames || 48) });
    const layout = sheetLayout(times.frames, maxImages, o.aspect, o.srcW);
    return { times, layout };
  }

  // ---------------- browser only ----------------
  function seekTo(video, t) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err) => {
        if (settled) return; settled = true;
        video.removeEventListener("seeked", onSeeked); video.removeEventListener("error", onError); clearTimeout(timer);
        if (err) return reject(err);
        // give the browser one paint so drawImage sees the new picture
        let fired = false; const go = () => { if (!fired) { fired = true; resolve(); } };
        if (root.requestAnimationFrame) root.requestAnimationFrame(go);
        setTimeout(go, 120);
      };
      const onSeeked = () => finish();
      const onError = () => finish(new Error("The video could not be read at " + t.toFixed(2) + " s."));
      // Some browsers send no "seeked" for a seek to the frame already shown, so do not wait
      // for the event alone. But never draw while the seek is still running: that would stamp
      // an old picture with a new time. A slow device gets up to SEEK_WAIT, then a clear error.
      const began = Date.now();
      let timer = setTimeout(function check() {
        if (!video.seeking) return finish();
        if (Date.now() - began > SEEK_WAIT) return finish(new Error("The video is taking too long to jump to " + t.toFixed(2) + " s on this device."));
        timer = setTimeout(check, 500);
      }, 1500);
      video.addEventListener("seeked", onSeeked); video.addEventListener("error", onError);
      try { video.currentTime = t; } catch (e) { finish(e); }
    });
  }
  const toBlob = (canvas, quality) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error("The browser could not encode a frame sheet.")), "image/jpeg", quality));

  // Captures the planned frames from `video` and returns JPEG sheets. The video
  // is paused and left where it was. o: { signal, onProgress(done, total), quality }
  async function capture(video, pl, o) {
    o = o || {};
    const doc = root.document, L = pl.layout, T = pl.times;
    if (!video.videoWidth) throw new Error("The video has no picture to capture.");
    const was = { t: video.currentTime, paused: video.paused };
    video.pause();
    const canvas = doc.createElement("canvas"); canvas.width = L.cols * L.tileW; canvas.height = L.rows * L.tileH;
    const ctx = canvas.getContext("2d");
    const blobs = [], font = Math.max(13, Math.round(L.tileH * 0.075));
    try {
      for (let s = 0; s < L.sheets; s++) {
        ctx.fillStyle = "#000"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (let k = 0; k < L.perSheet; k++) {
          const i = s * L.perSheet + k; if (i >= L.frames) break;
          if (o.signal && o.signal.aborted) { const e = new Error("Cancelled."); e.code = "cancelled"; throw e; }
          await seekTo(video, T.abs[i]);
          const x = (k % L.cols) * L.tileW, y = Math.floor(k / L.cols) * L.tileH;
          ctx.drawImage(video, x, y, L.tileW, L.tileH);
          const label = stamp(T.rel[i]);
          ctx.font = "600 " + font + "px system-ui, sans-serif"; ctx.textBaseline = "top";
          const w = ctx.measureText(label).width + font * 0.7;
          ctx.fillStyle = "rgba(0,0,0,0.78)"; ctx.fillRect(x, y, w, font * 1.45);
          ctx.fillStyle = "#fff"; ctx.fillText(label, x + font * 0.35, y + font * 0.2);
          if (o.onProgress) o.onProgress(i + 1, L.frames);
        }
        blobs.push(await toBlob(canvas, o.quality || 0.85));
      }
    } finally {
      try { await seekTo(video, was.t); } catch (e) { /* leave the player where it is */ }
    }
    return blobs;
  }
  // Base64 body of a blob (no data: prefix), for providers that take JSON.
  function toBase64(blob) {
    return new Promise((res, rej) => { const fr = new root.FileReader(); fr.onload = () => res(String(fr.result).split(",", 2)[1] || ""); fr.onerror = () => rej(new Error("Could not read a frame sheet.")); fr.readAsDataURL(blob); });
  }

  const api = { TILE_CHOICES, SHEET_AREA, IMAGE_CAP, stamp, sampleTimes, sheetLayout, plan, seekTo, capture, toBase64 };
  if (typeof module !== "undefined") module.exports = api; else root.PPFrames = api;
})(this);
