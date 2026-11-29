// Page behaviour for the point review app. Everything that can be tested without
// a browser lives in the other files (core, review, frames, motion, providers,
// report). This file only wires them to the page.
(function () {
  "use strict";
  const C = PPCore, R = PPReview, RB = PPRubric, F = PPFrames, M = PPMotion, P = PPProviders, REP = PPReport;
  const $ = id => document.getElementById(id), KEY = "pp-review-v1:", BATCH_MAX = 12;
  let S = null, sel = null, url = null, meta = null, undo = [];
  let busy = null;          // { kind: "review" | "scan" | "clip", ctl, pointId }
  let sheets = null;        // { id, urls }: the frames of the latest review, in memory only
  let fps = 4;              // frames a second asked for in a review
  const consented = {};     // connection id -> true, for this page load

  // ---- storage that may be missing or full ----
  const store = {
    ok: true,
    get(k) { try { return localStorage.getItem(k); } catch (e) { this.ok = false; return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { this.ok = false; return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* nothing to remove */ } },
    keys() { try { const o = []; for (let i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); return o; } catch (e) { this.ok = false; return []; } },
  };
  const settingsStore = { getItem: k => store.get(k), setItem: (k, v) => { if (!store.set(k, v)) throw new Error("storage"); } };
  let settings = P.loadSettings(settingsStore);

  // ---- where the page is running ----
  // Inside a Claude page host, window.claude exists: Claude can be asked without
  // a key, other hosts cannot be called, and files are saved through the host.
  // off: why Claude was switched off for this view (the viewer declined, or the host refused), "" while usable.
  const env = { host: !!(window.claude && typeof window.claude.use === "function"), builtin: undefined, downloads: null, off: "" };

  function snap() { undo.push(JSON.stringify(S)); if (undo.length > 10) undo.shift(); }
  const fmt = t => { const m = Math.floor(t / 60); return m + ":" + (t % 60).toFixed(1).padStart(4, "0"); };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const words = s => String(s).replace(/_/g, " ");
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  function msg(el, t, cls) { $(el).innerHTML = t ? `<div class="msg ${cls}">${esc(t)}</div>` : ""; }
  function save() {
    if (!S) return;
    if (!store.set(KEY + C.fingerprintLoose(S.video), JSON.stringify(S)))
      msg("storemsg", "This browser is not saving the session (storage is off or full). Use Save session file before you close the page.", "warn");
  }

  // ---- dialogs built into the page (confirm and prompt do not exist in every host) ----
  // o: { text, ok, cancel (false hides it), input: { value, placeholder }, copy: text to show for copying }
  // Resolves true/false, or the typed string/null when o.input is set.
  // window.PP_AUTO_DIALOG, when a function, answers instead of the dialog (automated tests only).
  let dlgQueue = Promise.resolve();
  function ask(o) {
    if (typeof window.PP_AUTO_DIALOG === "function") return Promise.resolve(window.PP_AUTO_DIALOG(o));
    const show = () => new Promise(resolve => {
      const d = $("dlg"), inp = $("dlg-input"), cp = $("dlg-copy"), ok = $("dlg-ok"), cancel = $("dlg-cancel"), extra = $("dlg-extra");
      $("dlg-text").textContent = o.text;
      inp.hidden = !o.input; if (o.input) { inp.value = o.input.value || ""; inp.placeholder = o.input.placeholder || ""; }
      cp.hidden = o.copy == null; if (o.copy != null) cp.value = o.copy;
      ok.textContent = o.ok || "OK"; cancel.textContent = o.cancel || "Cancel"; cancel.hidden = o.cancel === false;
      extra.hidden = o.copy == null; extra.textContent = "Copy";
      extra.onclick = () => { cp.select(); navigator.clipboard && navigator.clipboard.writeText(o.copy).then(() => { extra.textContent = "Copied"; }, () => { extra.textContent = "Select and copy by hand"; }); };
      const done = v => { ok.onclick = cancel.onclick = d.oncancel = inp.onkeydown = extra.onclick = null; if (d.open) d.close(); resolve(v); };
      ok.onclick = () => done(o.input ? inp.value : true);
      cancel.onclick = () => done(o.input ? null : false);
      d.oncancel = e => { e.preventDefault(); done(o.input ? null : false); };
      inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); ok.click(); } };
      if (d.showModal) d.showModal(); else d.setAttribute("open", "");
      (o.input ? inp : o.copy != null ? cp : ok).focus();
    });
    const p = dlgQueue.then(show); dlgQueue = p.catch(() => {}); return p;
  }
  async function guarded(id, action, doit) {
    const l = C.lossOf(S, id, action);
    if (l && !(await ask({ text: l + " Continue? You can undo it afterwards.", ok: "Continue" }))) return false;
    snap(); doit(); return true;
  }
  async function copyText(text, el) {
    try { await navigator.clipboard.writeText(text); msg(el, "Copied.", "info"); }
    catch (e) { await ask({ text: "Copying is blocked here. Copy the text below yourself.", copy: text, ok: "Close", cancel: false }); }
  }
  // Saves through the page host when there is one, else as a normal download.
  async function saveFile(filename, data, type) {
    if (env.downloads) {
      try { await env.downloads.save({ filename, data }); return "saved"; }
      catch (e) { if (e && e.code === "declined") return "declined"; }
    }
    if (env.host) {   // a host page cannot start a download on its own
      if (typeof data === "string") { await ask({ text: "This view cannot save files. Copy the contents of " + filename + " below, or open this page in a browser on a computer to save it.", copy: data, ok: "Close", cancel: false }); return "shown"; }
      return "unavailable";
    }
    const a = document.createElement("a"), href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
    a.href = href; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
    return "saved";
  }
  const baseName = () => S.video.name.replace(/\.[^.]+$/, "");

  // ---- busy line under the video ----
  function setBusy(text) { $("busy").hidden = false; $("busytext").textContent = text; $("file").disabled = true; }
  function clearBusy() { busy = null; $("busy").hidden = true; $("file").disabled = false; }
  $("cancel").onclick = () => { if (busy && busy.ctl) busy.ctl.abort(); };
  const blocked = el => { if (!busy) return false; msg(el, "Wait for the current job to finish, or press Stop under the video.", "warn"); return true; };

  // ---- saved sessions ----
  function listSaved() {
    const out = [], seen = {};
    for (const k of store.keys()) if (k && k.startsWith(KEY)) { const r = C.load(store.get(k)); if (r.session && !seen[C.fingerprintLoose(r.session.video)]) { seen[C.fingerprintLoose(r.session.video)] = 1; out.push(r.session); } }
    $("saved").innerHTML = out.length && !S ? "Saved sessions (choose the same file to reopen): " + out.map(s => `${esc(s.video.name)} (${plural(s.points.length, "point")})`).join("; ") : "";
  }
  $("file").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); S = null; sel = null; undo = []; dropSheets(); render();
    const v = $("v"); v.ontimeupdate = null; v.src = url; $("player").hidden = false; $("fileinfo").textContent = "Loading " + f.name + " ...";
    await new Promise(r => { v.onloadedmetadata = r; v.onerror = r; });
    const d = v.duration;
    if (!isFinite(d)) { $("fileinfo").innerHTML = '<div class="msg err">This browser could not read that video. It may use a format the browser does not play. No session was created.</div>'; return; }
    meta = { name: f.name, size: f.size, lastModified: f.lastModified, duration: d };
    const loose = KEY + C.fingerprintLoose(meta), exact = KEY + C.fingerprint(meta);
    let raw = store.get(loose); const legacy = raw == null ? store.get(exact) : null;
    if (raw == null) raw = legacy;
    const r = C.load(raw);
    S = r.session || C.newSession(meta);
    if (r.session) { S.video.lastModified = meta.lastModified; if (legacy != null) store.del(exact); save(); }
    $("fileinfo").innerHTML = esc(f.name) + " | " + (f.size / 1e6).toFixed(1) + " MB | " + fmt(d) +
      (r.session ? ` | <b>restored ${S.points.length} saved points</b> (matched by name, size and duration)` : " | new session") +
      (r.warning ? `<div class="msg warn">${esc(r.warning)}</div>` : "");
    render();
  };

  // ---- marking ----
  $("setS").onclick = () => { $("s").value = $("v").currentTime.toFixed(2); };
  $("setE").onclick = () => { $("e").value = $("v").currentTime.toFixed(2); };
  $("add").onclick = () => {
    if (!S) return msg("markmsg", "Choose a video first.", "err");
    try {
      const a = parseFloat($("s").value), b = parseFloat($("e").value), w = C.validateBounds(S.points, a, b, S.video.duration);
      const p = C.addPoint(S, a, b); sel = p.id; save(); render();
      msg("markmsg", "Added point " + p.n + (w.warn ? " (" + w.warn + ")" : ""), w.warn ? "warn" : "info");
    } catch (x) { msg("markmsg", x.message, "err"); }
  };
  $("suggest").onclick = async () => {
    if (!S) return msg("markmsg", "Choose a video first.", "err");
    if (blocked("markmsg")) return;
    const v = $("v"), ctl = new AbortController(); busy = { kind: "scan", ctl }; v.ontimeupdate = null;
    setBusy("Scanning the video for activity ... 0%"); render();
    try {
      const r = await M.scan(v, { signal: ctl.signal, onProgress: f => setBusy("Scanning the video for activity ... " + Math.round(f * 100) + "%") });
      const segs = M.segment(r.samples, { duration: S.video.duration, sensitivity: $("sens").value });
      if (!segs.length) msg("markmsg", "No active stretch stood out" + (r.stalled ? " (the scan stopped early because playback stalled)" : "") + ". Try a higher sensitivity, or mark points by hand.", "warn");
      else {
        snap(); const res = C.addSuggested(S, segs); save();
        const long = segs.filter(g => g.long).length;
        msg("markmsg", "Added " + plural(res.added, "suggested point") + (res.skipped ? ", skipped " + res.skipped + " that overlap a point you already have" : "") +
          ". Each one must be trimmed and confirmed before it can be reviewed." + (long ? " " + long + " run longer than 25 s and probably hold more than one point." : "") +
          (r.stalled ? " The scan stopped early because playback stalled." : ""), res.added ? "info" : "warn");
      }
    } catch (x) { msg("markmsg", x.code === "cancelled" ? "Scan stopped. No points were added." : "The scan failed: " + x.message, x.code === "cancelled" ? "info" : "err"); }
    clearBusy(); render();
  };

  // ---- player and profile ----
  document.querySelectorAll("input[name=pl]").forEach(r => r.onchange = () => { if (!S) { r.checked = false; return; } C.setPlayer(S, r.value); save(); render(); });
  for (const k of ["hand", "level"]) $(k).onchange = () => { if (!S) { $(k).value = ""; return; } C.setProfile(S, k, $(k).value); save(); render(); };

  // ---- session file, report, undo ----
  $("export").onclick = async () => {
    const r = await saveFile(baseName() + ".pp-session.json", C.exportSession(S), "application/json");
    if (r === "saved") msg("sessmsg", "Saved a session file with " + plural(S.points.length, "point") + ". Includes any practice scores, model reviews and pasted responses. Contains no video.", "info");
    else if (r === "declined") msg("sessmsg", "The file was not saved.", "warn");
  };
  $("report").onclick = async () => {
    const r = await saveFile(baseName() + ".review.md", REP.markdown(S), "text/markdown");
    if (r === "saved") msg("sessmsg", "Saved the report. It is text only: no video and no frames.", "info");
    else if (r === "declined") msg("sessmsg", "The report was not saved.", "warn");
  };
  $("undobtn").onclick = () => { if (!undo.length) return; S = JSON.parse(undo.pop()); if (sel && !S.points.find(x => x.id === sel)) sel = null; save(); render(); msg("sessmsg", "Undid the last change.", "info"); };
  $("impbtn").onclick = () => $("impfile").click();
  $("impfile").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f || !S) return;
    try {
      const ns = C.importSession(await f.text(), meta);
      const hasDr = Object.keys(S.drafts || {}).length > 0;
      if ((S.points.length || S.practice) && !(await ask({ text: "Replace the " + plural(S.points.length, "current point") + " with " + plural(ns.points.length, "point") + " from the file?" +
        (S.practice ? " This replaces your current practice card." : "") +
        (hasDr ? " Text you typed but did not import is not in the file and will be replaced (lost unless you press Undo right after)." : ""), ok: "Replace" })))
        return msg("sessmsg", "Import cancelled; nothing changed.", "info");
      snap(); S = ns; sel = null; save(); render(); msg("sessmsg", "Loaded " + plural(ns.points.length, "point") + " from the session file (file name, size and duration matched).", "info");
    } catch (x) { msg("sessmsg", x.message, "err"); }
  };

  // ---- practice card ----
  async function setCue(text) {
    const card = C.newPracticeCard(text);
    if (S.practice && Object.keys(S.practice.marks).length && !(await ask({ text: "Changing the cue clears all its point scores. Continue?", ok: "Change cue" }))) return false;
    snap(); S.practice = card; save(); render(); return true;
  }
  $("setcue").onclick = async () => {
    const cue = await ask({ text: "What will you count in your own play? For example: My first receive landed on the table.", input: { value: (S.practice && S.practice.cue) || "", placeholder: "One thing you can see and count" }, ok: "Set cue" });
    if (cue === null || cue === false || cue === undefined || (S.practice && String(cue).trim() === S.practice.cue)) return;
    try { await setCue(String(cue)); } catch (x) { msg("practicemsg", x.message, "err"); }
  };
  $("card").onclick = () => saveFile(baseName() + ".practice.txt", C.practiceCard(S), "text/plain;charset=utf-8");

  // ---- keys ----
  document.addEventListener("keydown", e => {
    if ($("dlg").open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    const v = $("v"), k = e.key, tg = e.target.tagName;
    if ((tg === "BUTTON" || tg === "A" || tg === "SUMMARY") && (k === " " || k === "Enter")) return;
    if (tg === "VIDEO" && (k === " " || k === "ArrowLeft" || k === "ArrowRight")) return;
    if (k === "s") $("setS").click(); else if (k === "e") $("setE").click(); else if (k === "a") $("add").click();
    else if (busy) return;
    else if (k === "ArrowLeft") { v.currentTime = Math.max(0, v.currentTime - (e.shiftKey ? 0.1 : 1)); e.preventDefault(); }
    else if (k === "ArrowRight") { v.currentTime = Math.min(v.duration || 0, v.currentTime + (e.shiftKey ? 0.1 : 1)); e.preventDefault(); }
    else if (k === " ") { v.paused ? playNow(v) : v.pause(); e.preventDefault(); }
  });
  function playPoint(p, from) {
    if (busy) return;
    const v = $("v"); v.currentTime = from == null ? p.start : from; playNow(v);
    v.ontimeupdate = () => { if (v.currentTime >= p.end) { v.pause(); v.ontimeupdate = null; } };
  }

  // A browser may refuse to start playback; the viewer can still press play on the player.
  function playNow(v) { const r = v.play(); if (r && r.catch) r.catch(() => {}); }

  // ---- model connection ----
  // Returns null (none), { error } (set up but incomplete), or a usable connection.
  function activeModel() {
    if (env.host) {
      if (!env.builtin || !env.builtin.images || env.off) return null;
      return { id: "builtin", label: "Claude (built into this page)", maxImages: Math.min(env.builtin.images.maxCount || 4, F.IMAGE_CAP), bill: "It uses your own Claude account and counts against its usage.",
        call: (prompt, blobs, o) => P.callBuiltin(env.builtin.sample, prompt, blobs, o) };
    }
    const k = P.kind(settings.provider); if (!k) return null;
    const cfg = settings.cfg[k.id];
    try { P.buildRequest(k.id, cfg, "", []); } catch (e) { return { id: k.id, label: k.name, error: e.message }; }
    return { id: k.id, label: k.name, maxImages: Math.min(P.HTTP_IMAGE_CAP, F.IMAGE_CAP), bill: "The call uses your own key and is billed to it.",
      call: async (prompt, blobs, o) => P.call(k.id, cfg, prompt, await Promise.all(blobs.map(F.toBase64)), o) };
  }
  function modelHint() {
    const m = activeModel();
    if (m && !m.error) return "Sends still frames of this clip to " + m.label + ". The video itself does not leave this device.";
    if (m && m.error) return m.error + " See Model connection below.";
    if (env.host && env.builtin === undefined) return "Checking whether Claude is available in this page ...";
    if (env.host && env.off) return env.off + " Reload the page to be asked again, or use the by-hand steps.";
    if (env.host) return "No model is available in this view. Use the by-hand steps.";
    return "No model is connected. Set one up under Model connection below, or use the by-hand steps.";
  }
  function renderModel() {
    const el = $("modelbody"), m = activeModel();
    $("modelline").textContent = m && !m.error ? "Model: " + m.label : "No model connected";
    if (env.host) {
      if (env.builtin === undefined) el.innerHTML = '<p class="muted" id="modelstate">Checking whether Claude is available in this page ...</p>';
      else if (env.off) el.innerHTML = `<div class="msg warn" id="modelstate">${esc(env.off)} Reviews with Claude are off until you reload this page. The by-hand steps under each point still work.</div>`;
      else if (m) el.innerHTML = `<div class="msg info" id="modelstate">Connected: Claude, built into this page.</div><p class="muted">Reviews run on your own Claude account and count against its usage. Up to ${m.maxImages} images go out per review. Claude asks your permission the first time.</p>`;
      else if (env.builtin) el.innerHTML = '<div class="msg warn" id="modelstate">Claude is available here, but this view cannot send it images, so it cannot review frames. Use the by-hand steps under each point.</div>';
      else el.innerHTML = '<div class="msg warn" id="modelstate">Claude is not available in this view. Opening this page inside the Claude app or on claude.ai may make it available. The by-hand steps under each point work everywhere.</div>';
      return;
    }
    if (el.dataset.provider === settings.provider && $("prov")) return refreshModelState();
    el.dataset.provider = settings.provider;
    const k = P.kind(settings.provider), cfg = k ? settings.cfg[k.id] : null;
    el.innerHTML = `<p class="muted">This page was opened without a Claude host, so it needs your own model access. Nothing is sent until you press a Review button.</p>
      <div class="field"><label for="prov">Provider</label><select id="prov"><option value="">None (by hand only)</option>${P.KINDS.map(x => `<option value="${x.id}" ${x.id === settings.provider ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>` +
      (k ? `<div class="field"><label for="base">Address</label><input type="text" id="base" value="${esc(cfg.baseUrl)}" autocomplete="off" spellcheck="false" placeholder="https://..."></div>
      <div class="field"><label for="key">API key${k.needsKey ? "" : " (optional)"}</label><input type="password" id="key" value="${esc(cfg.key)}" autocomplete="off" spellcheck="false"></div>
      <div class="field"><label for="mdl">Model</label><input type="text" id="mdl" list="mdls" value="${esc(cfg.model)}" autocomplete="off" spellcheck="false"><datalist id="mdls"></datalist></div>
      <div class="field"><label><input type="checkbox" id="remember" ${settings.remember ? "checked" : ""}> Remember keys on this computer</label></div>
      <div class="row"><button id="loadmodels">Load model list</button><button id="forget">Forget this key</button></div>
      <p class="muted">${esc(k.keyHint)} The key is sent only to the address above and never written to a session file or report. Unless you tick Remember, it is kept only until you close or reload this page. A remembered key sits in this browser's storage, where other pages opened from files on this computer can read it.</p>` : "") +
      '<div id="modelmsg"></div><div id="modelstate"></div>';
    $("prov").onchange = () => { settings.provider = $("prov").value; saveSettings(); renderModel(); renderDetail(); };
    if (!k) return refreshModelState();
    const bind = (id, f) => { $(id).oninput = () => { cfg[f] = $(id).value; saveSettings(); refreshModelState(); refreshReviewButtons(); }; };
    bind("base", "baseUrl"); bind("key", "key"); bind("mdl", "model");
    $("remember").onchange = () => { settings.remember = $("remember").checked; saveSettings(); msg("modelmsg", settings.remember ? "Keys will be kept in this browser's storage." : "Keys are no longer stored; they last until you close this page.", "info"); };
    $("forget").onclick = () => { cfg.key = ""; $("key").value = ""; saveSettings(); refreshModelState(); refreshReviewButtons(); msg("modelmsg", "Key removed from this page and this browser.", "info"); };
    $("loadmodels").onclick = async () => {
      msg("modelmsg", "Asking " + k.name + " for its model list ...", "info");
      try {
        const ids = await P.listModels(k.id, cfg, {});
        $("mdls").innerHTML = ids.map(i => `<option value="${esc(i)}"></option>`).join("");
        msg("modelmsg", ids.length ? plural(ids.length, "model") + " listed. Start typing in the Model box to pick one." : "The provider returned an empty list.", ids.length ? "info" : "warn");
      } catch (x) { msg("modelmsg", x.message, "err"); }
    };
    refreshModelState();
  }
  function saveSettings() { if (!P.saveSettings(settingsStore, settings)) msg("modelmsg", "This browser is not saving settings, so they last only until you close the page.", "warn"); }
  function refreshModelState() {
    const m = activeModel(), el = $("modelstate"); if (!el) return;
    $("modelline").textContent = m && !m.error ? "Model: " + m.label : "No model connected";
    el.innerHTML = !m ? "" : m.error ? `<div class="msg warn">${esc(m.error)}</div>` : `<div class="msg info">Ready: ${esc(m.label)}.</div>`;
  }
  function refreshReviewButtons() {
    const m = activeModel(), ok = !!m && !m.error && !busy;
    for (const id of ["analyze", "retry", "reanalyze"]) { const a = $(id); if (a) a.disabled = !ok; }
    const h = $("analyzehint"); if (h) h.textContent = modelHint();
    $("analyzeall").disabled = !ok || !S || !S.points.some(p => p.status === "draft" && !p.suggested);
  }

  // ---- reviewing a point with a model ----
  function dropSheets() { if (sheets) sheets.urls.forEach(u => URL.revokeObjectURL(u)); sheets = null; }
  async function consent(m, pl) {
    if (consented[m.id]) return true;
    const yes = await ask({ ok: "Send frames", text: "Send still frames of this point to " + m.label + "?\n\n" + plural(pl.layout.sheets, "image") + " holding " + pl.layout.frames +
      " frames will leave this device. Other people in the video can be recognised in them, so only send footage you are allowed to share. " + m.bill +
      "\n\nYou will not be asked again until you reload the page." });
    if (yes) consented[m.id] = true;
    return !!yes;
  }
  // Returns { ok, stop }. stop means a batch should not go on to the next point.
  async function reviewPoint(p, o) {
    o = o || {};
    const m = activeModel();
    if (!m || m.error) { msg("dmsg", modelHint(), "warn"); return { ok: false, stop: true }; }
    const v = $("v"), was = { start: p.start, end: p.end };
    let pl;
    try { pl = F.plan(p.start, p.end, { detail: fps, maxImages: m.maxImages, aspect: v.videoWidth / v.videoHeight, srcW: v.videoWidth }); }
    catch (x) { msg("dmsg", "This clip cannot be captured: " + x.message, "err"); return { ok: false, stop: true }; }
    const ctl = new AbortController(); busy = { kind: "review", ctl, pointId: p.id }; v.ontimeupdate = null;
    if (!(await consent(m, pl))) { clearBusy(); render(); msg("dmsg", "Nothing was sent.", "info"); return { ok: false, stop: true }; }
    const prompt = R.buildPrompt({ images: pl.layout.sheets, frames: pl.layout.frames, duration: p.end - p.start, spacing: pl.times.spacing,
      profile: { side: S.player, hand: S.profile && S.profile.hand, level: S.profile && S.profile.level } });
    const run = { provider: m.label, model: "", promptVersion: R.PROMPT_VERSION, at: new Date().toISOString(), frames: pl.layout.frames, images: pl.layout.sheets,
      spacing: Math.max(0.001, Math.round(pl.times.spacing * 1000) / 1000), truncated: false };
    const still = () => { const c = S && S.points.find(x => x.id === p.id); return c && c.start === was.start && c.end === was.end ? c : null; };
    const fail = why => {
      if (!still()) return;
      try { snap(); C.recordModelFailure(S, p.id, { error: why, run, promptText: prompt }); save(); }
      catch (x) { undo.pop(); msg("sessmsg", "Point " + p.n + ": " + why, "err"); }
    };
    let res = { ok: false, stop: false };
    setBusy("Point " + p.n + ": capturing frames 0/" + pl.layout.frames); render();
    try {
      const blobs = await F.capture(v, pl, { signal: ctl.signal, onProgress: (d, t) => setBusy("Point " + p.n + ": capturing frames " + d + "/" + t) });
      dropSheets(); sheets = { id: p.id, urls: blobs.map(b => URL.createObjectURL(b)) };
      setBusy("Point " + p.n + ": waiting for " + m.label + " ...");
      const out = await m.call(prompt, blobs, { signal: ctl.signal, fresh: !!o.fresh, onText: u => setBusy("Point " + p.n + ": reading the answer (" + u.text.length + " characters) ...") });
      run.model = String(out.model || "").slice(0, 120); run.truncated = !!out.truncated;
      if (!still()) msg("sessmsg", "Point " + p.n + " changed while it was being reviewed, so the answer was thrown away.", "warn");
      else {
        let review = null;
        try { review = R.parseReview(out.text, { duration: p.end - p.start }); }
        catch (x) { fail("The model answered, but not with a usable review" + (out.truncated ? " (the answer was cut short)" : "") + ": " + x.message); }
        if (review) { snap(); C.recordModelReview(S, p.id, { text: out.text, review, run, promptText: prompt }); save(); res = { ok: true, stop: false }; }
      }
    } catch (x) {
      if (x.code === "cancelled") { msg("sessmsg", "Stopped. Nothing was saved for point " + p.n + ".", "info"); res = { ok: false, stop: true }; }
      else if (m.id === "builtin" && (P.BUILTIN_OFF.includes(x.code) || x.code === "images_unavailable")) {
        // The host will refuse every later call in this view. Nothing about this point failed, so nothing is recorded on it.
        if (x.code === "images_unavailable") env.builtin = { sample: env.builtin.sample, images: null }; else env.off = x.message;
        msg("sessmsg", x.message + " Point " + p.n + " was left as it was.", "warn"); res = { ok: false, stop: true, why: x.message, quiet: true };
      }
      else { fail(x.message || "The review failed."); res = { ok: false, stop: !!x.stop, why: x.message }; }
    } finally { clearBusy(); render(); }
    return res;
  }
  $("analyzeall").onclick = async () => {
    if (!S || blocked("batchmsg")) return;
    const todo = S.points.filter(p => p.status === "draft" && !p.suggested), take = todo.slice(0, BATCH_MAX);
    if (!take.length) return msg("batchmsg", "No confirmed point is waiting for a review.", "info");
    let done = 0, failed = 0, stop = null;
    for (const p of take) {
      const cur = S.points.find(x => x.id === p.id); if (!cur || cur.status !== "draft") continue;
      sel = cur.id; msg("batchmsg", "Reviewing point " + cur.n + " (" + (done + failed + 1) + " of " + take.length + ") ...", "info");
      const r = await reviewPoint(cur);
      if (r.ok) done++; else if (r.stop) { stop = r.why || "stopped"; if (r.why && !r.quiet) failed++; break; } else failed++;
    }
    const left = S.points.filter(p => p.status === "draft" && !p.suggested).length;
    msg("batchmsg", "Reviewed " + plural(done, "point") + (failed ? ", " + failed + " failed" : "") + (stop ? ". Stopped early: " + stop : ".") +
      (left ? " " + plural(left, "confirmed point") + " still waiting." : ""), failed || stop ? "warn" : "info");
  };

  // ---- rendering ----
  function tlink(p, a, b, inert) {
    const lab = R.clock(a) + (b != null && b - a >= 0.01 ? "–" + R.clock(b) : "");
    return inert ? `<span class="ts">${lab}</span>` : `<a class="ts" data-t="${Math.round((p.start + a) * 100) / 100}" title="play from here">${lab}</a>`;
  }
  function obsHtml(p, o, inert) {
    return `<li class="obs ${o.verdict}"><span class="chip ${o.verdict}">${o.verdict === "fault" ? "fix" : "good"}</span> <b>${esc(RB.byId(o.rubric_id).title)}</b> ${tlink(p, o.t0, o.t1, inert)}<br>${esc(o.seen)}${o.cue ? `<br><span class="muted">Cue: ${esc(o.cue)}</span>` : ""}</li>`;
  }
  function structuredHtml(p, rv, inert) {
    const r = rv.review, run = rv.run, flags = R.reviewFlags(r, { spacing: run.spacing });
    let h = `<div class="tag" id="srctag">${esc(rv.source)}</div>
      <p class="muted" id="runline">${esc(run.provider)}${run.model ? ", " + esc(run.model) : ""} · ${run.frames} frames about ${run.spacing.toFixed(2)} s apart · prompt ${esc(run.promptVersion)} · ${esc(run.at.slice(0, 16).replace("T", " "))} UTC${run.truncated ? " · answer cut short" : ""}</p>
      <div class="msg info" id="scope">${esc(rv.note)}</div>`;
    if (flags.length) h += `<div class="msg warn" id="flags"><b>Check before trusting this:</b><ul>${flags.map(f => `<li>${esc(f)}</li>`).join("")}</ul></div>`;
    h += `<p class="kv" id="bounds"><b>Clip:</b> read as starting ${esc(words(r.boundaries.start))} and ending ${esc(words(r.boundaries.end))}.</p>`;
    const sides = rv.side ? [rv.side, rv.side === "near" ? "far" : "near"] : ["near", "far"];
    sides.forEach((side, i) => {
      const obs = r.observations.filter(o => o.player === side);
      const title = rv.side ? (i === 0 ? "You (" + side + " player)" : "Other player (" + side + ")") : side[0].toUpperCase() + side.slice(1) + " player";
      const body = obs.length ? `<ul class="plain">${obs.map(o => obsHtml(p, o, inert)).join("")}</ul>` : '<p class="muted">No notes for this player from these frames.</p>';
      h += rv.side && i === 1 ? `<details><summary>${title}: ${plural(obs.length, "note")}</summary>${body}</details>` : `<h3>${title}</h3><div class="obsbox" data-side="${side}">${body}</div>`;
    });
    h += `<h3>How it ended</h3><p class="kv" id="outcome">${r.outcome.determinable ? (r.outcome.t != null ? tlink(p, r.outcome.t, null, inert) + " " : "") + esc(r.outcome.text) : "Not determinable from these frames." + (r.outcome.text ? " " + esc(r.outcome.text) : "")}</p>`;
    if (r.moments.length) h += `<details id="moments"><summary>Moment by moment (${r.moments.length})</summary><ul class="plain">${r.moments.map(m => `<li>${tlink(p, m.t0, m.t1, inert)} <span class="chip ${m.tag}">${m.tag}</span> ${esc(m.text)}</li>`).join("")}</ul></details>`;
    if (r.not_assessed.length) h += `<h3>Could not be judged</h3><ul id="notassessed">${r.not_assessed.map(n => `<li>${esc(n)}</li>`).join("")}</ul>`;
    return h;
  }
  function planHtml(s, inert) {
    const pl = R.buildPlan(s, s.player);
    if (!pl.ok) return `<p class="muted" id="planwhy">${esc(pl.reason)}</p>`;
    const ev = e => inert ? `<span class="ts">Point ${e.n} at ${R.clock(e.t0)}</span>` : `<a class="ts ev" data-id="${esc(e.pointId)}" data-t="${Math.round((e.start + e.t0) * 100) / 100}" title="play this moment">Point ${e.n} at ${R.clock(e.t0)}</a>`;
    let h = `<p class="muted" id="planintro">For the ${pl.side} player. Counted from ${plural(pl.reviewed, "point")} a model reviewed. A fault is listed only when it shows up in at least ${pl.need} different points. This is a tally of unverified model notes: play the evidence before you trust a line.</p>`;
    if (pl.loose) h += `<div class="msg warn">${pl.loose} of those clips ${pl.loose === 1 ? "was" : "were"} not read as one whole point, which makes their notes less reliable.</div>`;
    if (!pl.fixes.length) h += '<div class="msg info" id="nofix">No repeating fault was visible in this footage.</div>';
    for (const f of pl.fixes) {
      const it = RB.byId(f.rubric_id);
      h += `<div class="fix" data-rubric="${f.rubric_id}"><h3>${f.rank}. ${esc(it.title)} <span class="muted">seen in ${f.points} of ${f.of} points</span></h3>
        <p class="kv"><b>Good looks like:</b> ${esc(it.good)}.</p><p class="kv"><b>Cue:</b> ${esc(it.cue)}.</p>
        <p class="kv"><b>Drill:</b> ${esc(it.drill.name)}. ${esc(it.drill.how)} ${esc(it.drill.dose)}. <span class="muted">A generic drill for this item, not chosen from your footage.</span></p>
        <p class="kv"><b>Confidence:</b> ${f.confidence}${f.confidence_reason ? ". " + esc(f.confidence_reason) : "."}</p>
        <ul class="plain">${f.evidence.map(e => `<li>${ev(e)} ${esc(e.seen)}</li>`).join("")}</ul>
        ${inert ? "" : `<div class="row"><button class="usecue" data-id="${f.rubric_id}">Count this in my practice card</button></div>`}</div>`;
    }
    if (pl.once.length) h += `<h3>Seen, but not often enough to call a pattern</h3><ul>${pl.once.map(o => `<li>${esc(RB.byId(o.rubric_id).title)}: ${o.evidence.map(ev).join(", ")}</li>`).join("")}</ul>`;
    if (pl.working.length) h += `<h3>Working well</h3><ul>${pl.working.map(w => `<li>${esc(RB.byId(w.rubric_id).title)}: marked good in ${w.points} points (${w.evidence.map(ev).join(", ")})</li>`).join("")}</ul>`;
    if (pl.notAssessed.length || pl.silent) h += `<h3>Could not be judged</h3><ul>${pl.notAssessed.map(n => `<li>${esc(n.text)}${n.points > 1 ? " (" + n.points + " points)" : ""}</li>`).join("")}${pl.silent ? `<li>${plural(pl.silent, "reviewed point")} with no notes at all for the ${pl.side} player.</li>` : ""}</ul>`;
    if (pl.pasted) h += `<p class="muted">${plural(pl.pasted, "pasted response")} not counted: free text cannot be tallied.</p>`;
    return h;
  }
  function renderPlan() {
    const has = !!S && S.points.some(p => p.status === "completed" && p.review);
    $("plan").hidden = !has; if (!has) { $("planbody").innerHTML = ""; return; }
    $("planbody").innerHTML = planHtml(S, false);
    $("planbody").querySelectorAll("a.ev").forEach(a => a.onclick = () => { const p = S.points.find(x => x.id === a.dataset.id); if (!p) return; sel = p.id; render(); playPoint(p, parseFloat(a.dataset.t)); });
    $("planbody").querySelectorAll("button.usecue").forEach(b => b.onclick = async () => {
      try { if (await setCue(RB.byId(b.dataset.id).count)) msg("practicemsg", "Practice cue set from the plan. Score each point under Point review, then download the card.", "info"); }
      catch (x) { msg("practicemsg", x.message, "err"); }
    });
  }
  function renderExample() {
    const box = $("example"); box.hidden = !!S; if (S) { $("examplebody").innerHTML = ""; return; }
    if ($("examplebody").innerHTML) return;
    const s = C.newSession({ name: "example", size: 1, lastModified: 0, duration: 400 }); C.setPlayer(s, "near");
    const run = { provider: "Example", model: "made-up notes", promptVersion: R.PROMPT_VERSION, at: "2026-01-01T12:00:00.000Z", frames: 24, images: 4, spacing: 0.3, truncated: false };
    const o = (rubric_id, verdict, t0, t1, seen, cue) => ({ player: "near", rubric_id, verdict, t0, t1, seen, cue });
    const notes = [
      [o("recovery", "fault", 3.2, 4.4, "After a wide reach the racket stays out at arm's length while the other player is already swinging.", "Hit, then back to ready"), o("ready_stance", "fault", 0.3, 1.5, "Standing upright with straight legs before play starts.", "Knees bent, racket in front")],
      [o("recovery", "fault", 2.1, 3.0, "Racket hangs by the hip after the stroke and comes up late for the next ball.", "Racket back to the chest"), o("balance", "good", 4.0, 4.9, "Head level and both feet planted through the last stroke.", "")],
      [o("recovery", "fault", 4.6, 5.8, "Still turned side-on and leaning away two frames after the stroke.", "Square up after each ball"), o("ready_stance", "fault", 0.0, 1.2, "Feet close together and weight on the heels before play starts.", "Feet wide, weight forward")],
      [o("footwork", "fault", 2.4, 3.3, "Reaches across the body with the feet planted.", "Small steps, then hit"), o("balance", "good", 3.6, 4.5, "Free arm out and head steady while moving to the left.", "")],
    ];
    notes.forEach((obs, i) => { const p = C.addPoint(s, 20 + i * 60, 27 + i * 60); C.recordModelReview(s, p.id, { text: "example", promptText: "", run,
      review: { boundaries: { start: "point_start", end: i === 3 ? "uncertain" : "point_end" },
        moments: [{ t0: 0, t1: 1.5, tag: "seen", text: "Both players stand at the table; the near player holds the racket low." }, { t0: 1.5, t1: 2.2, tag: "inferred", text: "A serve is probably played from the far end; the ball is not visible." }],
        outcome: { determinable: false, t: null, text: "The ball is not visible when the players stop." }, observations: obs, not_assessed: ["Racket angle at the moment of the hit"] } }); });
    const p0 = s.points[0];
    $("examplebody").innerHTML = '<div class="msg warn">Example with made-up notes. Nothing here comes from a video. Choose a video above to start your own.</div><h3>Practice plan</h3>' +
      planHtml(s, true) + "<details><summary>One point's review</summary>" + structuredHtml(p0, C.reviewFor(s, p0), true) + "</details>";
    $("examplebody").querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
  }
  function render() {
    listSaved();
    document.querySelectorAll("input[name=pl]").forEach(r => r.checked = !!S && S.player === r.value);
    $("hand").value = (S && S.profile && S.profile.hand) || ""; $("level").value = (S && S.profile && S.profile.level) || "";
    $("undobtn").disabled = !undo.length; $("export").disabled = !S || (!S.points.length && !S.practice); $("impbtn").disabled = !S; $("report").disabled = !S || !S.points.length;
    $("practice").hidden = !S; $("practicemsg").textContent = "";
    if (S) {
      $("cue").textContent = S.practice ? S.practice.cue : "Choose one observable cue to score while watching your own points.";
      $("tally").textContent = S.practice ? C.practiceSummary(S) : "";
      $("setcue").textContent = S.practice ? "Change cue" : "Set a practice cue"; $("card").hidden = !S.practice;
    }
    $("list").innerHTML = !S ? '<div class="muted">No video loaded.</div>' : !S.points.length ? '<div class="muted">No points yet. Mark one by hand, or let the app suggest some.</div>' : "";
    if (S) S.points.forEach(p => {
      const d = document.createElement("div"); d.className = "pt" + (p.id === sel ? " sel" : ""); d.dataset.id = p.id; d.tabIndex = 0;
      const b = busy && busy.pointId === p.id ? ["working", "REVIEWING"] : p.suggested ? ["suggested", "SUGGESTED"] : [p.status, p.status.toUpperCase()];
      d.innerHTML = `<span>Point ${p.n}: ${fmt(p.start)} to ${fmt(p.end)}</span><span class="badge ${b[0]}">${b[1]}</span>`;
      d.onclick = () => { sel = p.id; render(); playPoint(p); };
      d.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); d.click(); } };
      $("list").appendChild(d);
    });
    renderDetail(); renderPlan(); renderModel(); renderExample(); refreshReviewButtons();
  }
  function renderDetail() {
    const el = $("detail"), p = S && S.points.find(x => x.id === sel);
    if (!p) { el.innerHTML = '<h2>Point review</h2><div class="muted">Select a point.</div>'; return; }
    const rv = C.reviewFor(S, p), m = activeModel(), canReview = !!m && !m.error && !busy;
    const b = busy && busy.pointId === p.id ? ["working", "REVIEWING"] : p.suggested ? ["suggested", "SUGGESTED"] : [p.status, p.status.toUpperCase()];
    let h = `<h2>Point ${p.n} <span class="badge ${b[0]}" id="dstatus">${b[1]}</span></h2>
      <div class="row"><button id="pp">Play point</button><label>start <input type="number" id="es" step="0.1" value="${p.start}"></label>
      <label>end <input type="number" id="ee" step="0.1" value="${p.end}"></label><button id="eb">Save bounds</button><button id="del">Delete</button></div><div id="dmsg"></div>`;
    if (S.practice) h += `<div class="row"><label>My score for “${esc(S.practice.cue)}” <select id="practice-mark"><option value="">Unmarked</option>${Object.entries(C.practiceLabels).map(([key, label]) => `<option value="${key}" ${S.practice.marks[p.id] === key ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>`;
    if (p.suggested) h += `<div class="msg warn" id="sugbox">Suggested from motion, not from a serve or a score. Play it, trim the start and end to one whole point, then confirm. A model is not asked about a clip until its bounds are confirmed.</div>
      <div class="row"><button class="pri" id="confirm">Bounds look right</button></div>`;
    else if (p.status === "draft") {
      const side = S.player;
      h += `<div class="row"><button class="pri" id="analyze" ${canReview ? "" : "disabled"}>Review this point</button>
        <label>Frames <select id="fps">${[2, 4, 8].map(n => `<option value="${n}" ${n === fps ? "selected" : ""}>${n} a second</option>`).join("")}</select></label></div>
        <div class="muted" id="analyzehint">${esc(modelHint())}</div>
        <details id="manual" ${m && !m.error ? "" : "open"}><summary>Do it by hand with any chat app</summary>
        <p class="muted">Not analyzed. This route does not call a model from here. Export the clip, paste ONE prompt into a chat with the clip attached, then record which prompt you used.</p>
        <div class="row"><button id="cc">Copy ffmpeg cut command</button><button id="rec">Export clip file (records in real time)</button></div>
        <div class="row"><button id="cpn">Copy neutral prompt</button><button id="sentn">I sent the NEUTRAL prompt</button></div>
        <div class="muted">Neutral: names no player. The response is clip-level, never player-specific advice.</div>
        <div class="row"><button id="cps" ${side ? "" : "disabled"}>Copy prompt for ${side || "selected"} side</button><button id="sents" ${side ? "" : "disabled"}>I sent the ${side || "selected"}-SIDE prompt</button></div>
        <div class="muted">Side: the prompt explicitly asks for coaching of the ${side || "near/far"} player. ${side ? "" : "Select a player first. "}Which person that is stays unverified.</div></details>`;
    }
    if (p.status === "awaiting") h += `<div class="msg warn"><b>PENDING.</b> Waiting for you to paste a response. No review exists yet. Prompt used: ${p.promptMode === "side" ? "SIDE (" + esc(p.analysisPlayer) + ")" : "NEUTRAL"}. The response will be bound to that prompt.</div>
      <textarea id="resp" placeholder="Paste the model's full response here">${esc(C.getDraft(S, p.id, "resp"))}</textarea><div class="row"><button class="pri" id="imp">Import pasted response</button></div>
      <div class="row"><input type="text" id="ftxt" value="${esc(C.getDraft(S, p.id, "fail"))}" style="flex:1" placeholder="What did the provider show? (e.g. generic error, stalled)"><button id="fail">Record failure</button><button id="rst">Reset to draft</button></div>`;
    if (p.status === "failed") h += `<div class="msg err" id="failbox"><b>FAILED.</b> ${esc(p.error)}<br>No review exists for this point. Nothing here comes from another point or an earlier run.</div>
      <div class="row">${p.promptMode === "frames" ? `<button class="pri" id="retry" ${canReview ? "" : "disabled"}>Try again</button>` : ""}<button id="rst">Reset to draft</button></div>`;
    if (p.status === "completed") {
      if (rv.kind === "structured") h += structuredHtml(p, rv, false) + `<details><summary>Exact model reply and the prompt that was sent</summary><pre id="rawreply">${esc(p.response)}</pre><p class="muted">Prompt:</p><pre>${esc(p.promptText)}</pre></details>`;
      else if (rv.kind === "abstain") h += `<div class="msg warn" id="abstain"><b>NO ADVICE SHOWN.</b> ${esc(rv.reason)}</div>`;
      else h += `<div class="tag" id="srctag">${esc(rv.source)}</div><div class="msg info" id="scope">${esc(rv.note)}</div><p class="muted">Model output, not coach truth, no claims verified. Timestamps are assumed relative to the clip start; click to seek.</p><pre id="resptxt">${linkify(rv.text, p)}</pre>`;
      h += `<div class="row">${rv.kind === "structured" ? `<button id="reanalyze" ${canReview ? "" : "disabled"}>Review again</button>` : ""}<button id="rst">Discard ${rv.kind === "structured" ? "review" : "response"} and reset</button></div>`;
    }
    if (sheets && sheets.id === p.id && p.promptMode === "frames") h += `<details id="sheetsbox"><summary>Frames that were sent (${plural(sheets.urls.length, "image")})</summary><div class="sheets">${sheets.urls.map(u => `<img src="${u}" alt="Sheet of still frames from this clip">`).join("")}</div></details>`;
    el.innerHTML = h;

    const mark = $("practice-mark"); if (mark) mark.onchange = () => { C.setPracticeMark(S, p.id, mark.value); save(); $("tally").textContent = C.practiceSummary(S); };
    const rt = $("resp"); if (rt) rt.oninput = () => { C.setDraft(S, p.id, "resp", rt.value); save(); };
    const ft = $("ftxt"); if (ft) ft.oninput = () => { C.setDraft(S, p.id, "fail", ft.value); save(); };
    const on = (id, f) => { const x = $(id); if (x) x.onclick = () => { try { f(); save(); render(); } catch (e) { msg("dmsg", e.message, "err"); } }; };
    $("pp").onclick = () => playPoint(p);
    $("del").onclick = async () => { try { if (await guarded(p.id, "delete", () => { C.deletePoint(S, p.id); sel = null; })) { save(); render(); msg("sessmsg", "Point deleted. Undo is available.", "info"); } } catch (x) { msg("dmsg", x.message, "err"); } };
    $("eb").onclick = async () => {
      try {
        const ns = parseFloat($("es").value), ne = parseFloat($("ee").value), chg = Math.abs(ns - p.start) > 0.01 || Math.abs(ne - p.end) > 0.01;
        if (chg && !(await guarded(p.id, "edit", () => {}))) return;
        const r = C.editBounds(S, p.id, ns, ne); save(); render();
        if (r.discarded) msg("dmsg", "Bounds changed: the earlier state and response were discarded because they no longer match this clip.", "warn");
      } catch (x) { msg("dmsg", x.message, "err"); }
    };
    on("confirm", () => { snap(); C.confirmSuggested(S, p.id); });
    on("sentn", () => C.markSent(S, p.id, "neutral", PP_PROMPT)); on("sents", () => C.markSent(S, p.id, "side", PP_PROMPT));
    on("imp", () => C.importResponse(S, p.id, $("resp").value));
    on("fail", () => C.markFailed(S, p.id, $("ftxt").value));
    const rs = $("rst"); if (rs) rs.onclick = async () => { try { if (await guarded(p.id, "reset", () => C.resetPoint(S, p.id))) { save(); render(); msg("sessmsg", "Point reset. Undo is available.", "info"); } } catch (x) { msg("dmsg", x.message, "err"); } };
    const fp = $("fps"); if (fp) fp.onchange = () => { fps = parseInt(fp.value, 10) || 4; };
    const go = (id, o) => { const x = $(id); if (x) x.onclick = async () => { if (blocked("dmsg")) return; const cur = S.points.find(q => q.id === p.id); if (cur) await reviewPoint(cur, o); }; };
    go("analyze"); go("retry", { fresh: true });   // a host may replay a stored answer; a retry must ask again
    const ra = $("reanalyze"); if (ra) ra.onclick = async () => {
      if (blocked("dmsg")) return;
      try { if (await guarded(p.id, "reset", () => C.resetPoint(S, p.id))) { save(); render(); await reviewPoint(S.points.find(q => q.id === p.id), { fresh: true }); } } catch (x) { msg("dmsg", x.message, "err"); }
    };
    const cp = (id, t) => { const x = $(id); if (x) x.onclick = () => copyText(t, "dmsg"); };
    const rb = $("rec"); if (rb) rb.onclick = () => exportClip(p);
    cp("cpn", PP_PROMPT); if (S.player) cp("cps", C.buildPrompt(PP_PROMPT, "side", S.player)); cp("cc", C.ffmpegCut(S.video, p));
    el.querySelectorAll("a.ts").forEach(a => a.onclick = () => playPoint(p, parseFloat(a.dataset.t)));
  }

  // ---- clip export for the by-hand route ----
  window.lastClip = null;
  async function exportClip(p) {
    const v = $("v");
    if (blocked("dmsg")) return;
    if (!v.captureStream || !window.MediaRecorder) return msg("dmsg", "This browser cannot record clips; use the ffmpeg command.", "err");
    busy = { kind: "clip", ctl: null }; v.ontimeupdate = null;
    msg("dmsg", "Recording " + (p.end - p.start).toFixed(1) + "s of playback ... keep this tab open.", "info");
    try {
      v.muted = true; await F.seekTo(v, p.start);
      const rec = new MediaRecorder(new MediaStream(v.captureStream().getVideoTracks()), { mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm" });
      const ch = []; rec.ondataavailable = e => e.data.size && ch.push(e.data);
      const done = new Promise(r => rec.onstop = r); rec.start(); await v.play();
      await new Promise(r => { v.ontimeupdate = () => { if (v.currentTime >= p.end) { v.pause(); v.ontimeupdate = null; r(); } }; });
      rec.stop(); await done;
      const b = new Blob(ch, { type: "video/webm" }); window.lastClip = { size: b.size, point: p.n, start: p.start, end: p.end };
      if (!b.size) msg("dmsg", "Recording produced no data.", "err");
      else {
        const r = await saveFile("point-" + p.n + ".webm", b, "video/webm");
        msg("dmsg", r === "saved" ? "Exported point-" + p.n + ".webm (" + (b.size / 1e6).toFixed(2) + " MB). Video only (no audio), a real-time re-encode of playback, quality not guaranteed."
          : r === "declined" ? "The clip was not saved." : "This view cannot save the clip. Use the ffmpeg command on a computer.", r === "saved" ? "info" : "warn");
      }
    } catch (x) { msg("dmsg", "The clip could not be recorded: " + x.message, "err"); }
    busy = null; refreshReviewButtons();
  }
  function linkify(text, p) {
    let out = "", i = 0;
    for (const t of C.parseTimestamps(text)) {
      out += esc(text.slice(i, t.index)); const lab = esc(text.substr(t.index, t.length)), s = C.seekTarget(p, t.seconds);
      out += s.ok ? `<a class="ts" data-t="${s.abs}" title="seek to ${fmt(s.abs)} in the video">${lab}</a>` : `<span title="beyond this clip's length" style="color:var(--bad)">${lab}</span>`;
      i = t.index + t.length;
    }
    return out + esc(text.slice(i));
  }

  // ---- start ----
  if (env.host) {
    P.detectBuiltin(window).then(b => { env.builtin = b; renderModel(); renderDetail(); refreshReviewButtons(); });
    Promise.resolve().then(() => window.claude.use("downloads")).then(d => { env.downloads = d || null; }, () => { env.downloads = null; });
  } else env.builtin = null;
  render();
  if (!store.ok) msg("storemsg", "This browser is not letting the page save anything. Your work lasts until you close the page, so use Save session file.", "warn");
})();
