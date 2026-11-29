// Model connections for the point review. Two kinds:
//  - "builtin": Claude through the page host (a published Claude artifact). No
//    key. The viewer's own Claude account answers and the host asks consent.
//  - own-key HTTP providers, for the page opened from disk or self-hosted:
//    Anthropic, Google Gemini, and any OpenAI-compatible endpoint (OpenRouter,
//    a local model server). The key stays in this browser and is sent only to
//    the address shown in the settings.
// Request and reply shapes follow each provider's public docs as read on
// 2026-11-28. They are exercised here against a local stand-in server only;
// see docs/app-limits.md. No DOM.
(function (root) {
  const KINDS = [
    { id: "anthropic", name: "Anthropic (Claude)", baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5-5", needsKey: true,
      keyHint: "An Anthropic API key. Calls are billed to it." },
    { id: "gemini", name: "Google (Gemini)", baseUrl: "https://generativelanguage.googleapis.com", model: "gemini-flash-latest", needsKey: true,
      keyHint: "A Gemini API key from Google AI Studio. Calls count against it." },
    { id: "openai", name: "OpenAI-compatible endpoint", baseUrl: "", model: "", needsKey: false,
      keyHint: "Optional. The base address must end where /chat/completions begins, for example https://openrouter.ai/api/v1 or http://localhost:11434/v1. The server must allow requests from a web page (CORS) and the model must accept images." },
  ];
  const kind = id => KINDS.find(k => k.id === id) || null;
  const MAX_TOKENS = 4096;
  const HTTP_IMAGE_CAP = 16;   // stays under limits that tighten above 20 images per request

  function fail(message, code, stop) { const e = new Error(message); e.code = code; e.stop = !!stop; return e; }
  // https anywhere; plain http only for a model server on this machine.
  function checkBase(u) {
    const s = String(u || "").trim().replace(/\/+$/, "");
    if (!s) throw fail("Enter the provider's base address.", "config", true);
    if (/^https:\/\/[^\s/]+/i.test(s)) return s;
    if (/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(s)) return s;
    throw fail("The address must start with https://, or http://localhost for a model server on this computer.", "config", true);
  }
  function checkCfg(id, cfg) {
    const k = kind(id); if (!k) throw fail("Unknown provider.", "config", true);
    const base = checkBase(cfg.baseUrl);
    const model = String(cfg.model || "").trim();
    if (!model) throw fail("Enter a model name.", "config", true);
    const key = String(cfg.key || "").trim();
    if (k.needsKey && !key) throw fail("Enter your API key for " + k.name + ".", "config", true);
    return { base, model, key };
  }

  function buildRequest(id, cfg, prompt, images) {
    const c = checkCfg(id, cfg);
    if (id === "anthropic") return {
      url: c.base + "/v1/messages",
      headers: { "content-type": "application/json", "x-api-key": c.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: { model: c.model, max_tokens: MAX_TOKENS, messages: [{ role: "user",
        content: images.map(d => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: d } })).concat([{ type: "text", text: prompt }]) }] } };
    if (id === "gemini") return {
      url: c.base + "/v1beta/models/" + encodeURIComponent(c.model) + ":generateContent",
      headers: { "content-type": "application/json", "x-goog-api-key": c.key },
      body: { contents: [{ parts: images.map(d => ({ inline_data: { mime_type: "image/jpeg", data: d } })).concat([{ text: prompt }]) }] } };
    const headers = { "content-type": "application/json" };
    if (c.key) headers.authorization = "Bearer " + c.key;
    return { url: c.base + "/chat/completions", headers,
      body: { model: c.model, messages: [{ role: "user",
        content: [{ type: "text", text: prompt }].concat(images.map(d => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + d } }))) }] } };
  }

  const errText = j => { const e = j && j.error; return e ? (typeof e === "string" ? e : (e.message || e.status || e.type || "")) : ""; };
  // Turns an HTTP reply into { text, truncated, model } or throws a readable error.
  function readResult(id, status, j) {
    const name = kind(id).name;
    if (status < 200 || status >= 300) {
      const why = errText(j) || "no reason given";
      if (status === 401 || status === 403) throw fail(name + " refused the key (" + status + "): " + why, "auth", true);
      if (status === 429) throw fail(name + " says too many requests or no quota left (429): " + why, "rate", true);
      if (status === 404) throw fail(name + " did not find that model or address (404): " + why, "notfound", true);
      throw fail(name + " returned an error (" + status + "): " + why, "http", status >= 500);
    }
    let text = "", truncated = false, model = "";
    if (id === "anthropic") {
      text = ((j && j.content) || []).filter(b => b && b.type === "text").map(b => b.text).join("");
      truncated = !!j && j.stop_reason === "max_tokens"; model = (j && j.model) || "";
      if (j && j.stop_reason === "refusal") throw fail(name + " declined to review these frames.", "refused", false);
    } else if (id === "gemini") {
      const c = j && j.candidates && j.candidates[0];
      if (!c) { const br = j && j.promptFeedback && j.promptFeedback.blockReason; throw fail(br ? name + " blocked the request (" + br + ")." : name + " sent no answer.", br ? "refused" : "empty", false); }
      text = ((c.content && c.content.parts) || []).filter(p => p && typeof p.text === "string" && !p.thought).map(p => p.text).join("");
      truncated = c.finishReason === "MAX_TOKENS"; model = (j && j.modelVersion) || "";
    } else {
      const c = j && j.choices && j.choices[0];
      const m = c && c.message && c.message.content;
      text = typeof m === "string" ? m : Array.isArray(m) ? m.filter(p => p && typeof p.text === "string").map(p => p.text).join("") : "";
      truncated = !!c && c.finish_reason === "length"; model = (j && j.model) || "";
    }
    if (!text.trim()) throw fail(name + " sent an empty answer.", "empty", false);
    return { text, truncated, model };
  }

  function modelsRequest(id, cfg) {
    const base = checkBase(cfg.baseUrl), key = String(cfg.key || "").trim();
    if (id === "anthropic") return { url: base + "/v1/models?limit=100", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" } };
    if (id === "gemini") return { url: base + "/v1beta/models?pageSize=200", headers: { "x-goog-api-key": key } };
    return { url: base + "/models", headers: key ? { authorization: "Bearer " + key } : {} };
  }
  function readModels(id, j) {
    if (id === "gemini") return ((j && j.models) || []).filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.indexOf("generateContent") >= 0)
      .map(m => String(m.name || "").replace(/^models\//, "")).filter(Boolean);
    return ((j && j.data) || []).map(m => m && m.id).filter(Boolean);
  }

  async function send(req, id, o) {
    const f = (o && o.fetch) || root.fetch;
    let res;
    try { res = await f(req.url, { method: req.body ? "POST" : "GET", headers: req.headers, body: req.body ? JSON.stringify(req.body) : undefined, signal: o && o.signal }); }
    catch (e) {
      if (e && e.name === "AbortError") throw fail("Cancelled.", "cancelled", true);
      let host = req.url; try { host = new URL(req.url).host; } catch (x) { /* keep the url */ }
      throw fail("Could not reach " + host + ". Check the address and your connection. A page can only call a service that allows requests from web pages (CORS).", "network", true);
    }
    let j = null; try { j = await res.json(); } catch (e) { /* not JSON */ }
    return { status: res.status, json: j };
  }
  async function call(id, cfg, prompt, images, o) {
    const r = await send(buildRequest(id, cfg, prompt, images), id, o);
    const out = readResult(id, r.status, r.json);
    if (!out.model) out.model = String(cfg.model).trim();
    return out;
  }
  async function listModels(id, cfg, o) {
    const r = await send(modelsRequest(id, cfg), id, o);
    if (r.status < 200 || r.status >= 300) readResult(id, r.status, r.json);
    return readModels(id, r.json);
  }

  // ---- Claude through the page host ----
  const BUILTIN_COPY = {
    not_granted: ["Claude was not allowed for this page, so nothing was sent.", true],
    sampling_disabled: ["Claude is not available for this account.", true],
    not_declared: ["This page is not set up to ask Claude.", true],
    capability_disabled: ["Claude cannot be used in this view.", true],
    capability_removed: ["Claude cannot be used in this view.", true],
    images_unavailable: ["This view cannot send images to Claude.", true],
    session_expired: ["Your Claude session has ended. Sign in again, then retry.", true],
    rate_limited: ["Claude is rate limited right now. Wait a minute, then retry.", true],
    image_rejected: ["Claude did not accept the frame images.", false],
    refused: ["Claude declined to review these frames.", false],
    empty_completion: ["Claude sent an empty answer.", false],
    prompt_too_large: ["The request was too large.", false],
    invalid_request: ["The page sent Claude a request it did not accept.", true],
    transform_error: ["The page sent Claude a request it did not accept.", true],
    queue_overflow: ["Too many requests were waiting for Claude.", true],
    cancelled: ["Cancelled.", true],
  };
  // After one of these the host will refuse every later call in this view, so the page
  // stops offering Claude until it is reloaded instead of asking again.
  const BUILTIN_OFF = ["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"];
  function builtinError(e) {
    const code = (e && e.code) || "upstream_error";
    if (code === "rate_limited" && e.reason === "usage_limit") return fail("You have reached your Claude usage limit. Reviews can continue when it resets.", code, true);
    const c = BUILTIN_COPY[code];
    return c ? fail(c[0], code, c[1]) : fail("Claude could not answer (" + code + "). Try again.", code, false);
  }
  // Resolves { sample, images } or null. `images` is null when this view can
  // ask Claude but cannot send it pictures.
  async function detectBuiltin(win) {
    try {
      if (!win || !win.claude || typeof win.claude.use !== "function") return null;
      const sample = await win.claude.use("sample");
      if (typeof sample !== "function") return null;
      let images = null;
      try { const lim = await sample.limits(); images = (lim && lim.images) || null; } catch (e) { images = null; }
      return { sample, images };
    } catch (e) { return null; }
  }
  // o: { signal, onText, fresh }. Returns { text, truncated, model }.
  async function callBuiltin(sample, prompt, blobs, o) {
    const opts = { images: blobs };
    if (o && o.signal) opts.signal = o.signal;
    if (o && o.onText) opts.onText = o.onText;
    if (o && o.fresh) opts.cache = false;
    try {
      const r = await sample(prompt, opts);
      return { text: r.text, truncated: !!r.truncated, model: r.modelApplied || ("Claude " + (r.modelTierApplied || "default") + " tier") };
    } catch (e) { throw builtinError(e); }
  }

  // ---- settings kept in this browser only (never in a session file) ----
  // A key is written to storage only when the user ticked "remember" (st.remember).
  // Otherwise it lives in memory for this page load: other file:// pages can read
  // this page's localStorage, so a stored key is exposed to any local HTML file.
  const STORE = "pp-model-v1";
  function loadSettings(storage) {
    const st = { provider: "", remember: false, cfg: {} };
    for (const k of KINDS) st.cfg[k.id] = { baseUrl: k.baseUrl, model: k.model, key: "" };
    try {
      const raw = JSON.parse(storage.getItem(STORE) || "null");
      if (raw && typeof raw === "object") {
        if (kind(raw.provider)) st.provider = raw.provider;
        st.remember = raw.remember === true;
        const fields = st.remember ? ["baseUrl", "model", "key"] : ["baseUrl", "model"];
        for (const k of KINDS) { const c = raw.cfg && raw.cfg[k.id]; if (c && typeof c === "object") for (const f of fields) if (typeof c[f] === "string") st.cfg[k.id][f] = c[f]; }
      }
    } catch (e) { /* unreadable settings are ignored */ }
    return st;
  }
  function saveSettings(storage, st) {
    const out = { provider: st.provider, remember: !!st.remember, cfg: {} };
    for (const id of Object.keys(st.cfg || {})) { const c = st.cfg[id] || {}; out.cfg[id] = { baseUrl: c.baseUrl, model: c.model, key: out.remember ? c.key : "" }; }
    try { storage.setItem(STORE, JSON.stringify(out)); return true; } catch (e) { return false; }
  }

  const api = { KINDS, kind, MAX_TOKENS, HTTP_IMAGE_CAP, checkBase, buildRequest, readResult, modelsRequest, readModels, call, listModels,
    detectBuiltin, callBuiltin, builtinError, BUILTIN_OFF, loadSettings, saveSettings, STORE };
  if (typeof module !== "undefined") module.exports = api; else root.PPProviders = api;
})(this);
