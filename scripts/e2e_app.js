// Real headless-Chrome end-to-end test of the review app.
//
//   node scripts/e2e_app.js MAIN.mp4 OTHER.mp4 OUTDIR [MOTION.mp4]
//
// The videos are SYNTHETIC test patterns from scripts/make_synthetic_videos.sh (no
// table tennis, no people); MAIN must be longer than 600 s. The app is served from
// http://127.0.0.1 by this script, next to a STAND-IN for the three model providers
// that answers with fixed synthetic text. No request leaves this machine, no real
// key is used, and nothing here says anything about how a real model behaves.
// Parts: 1 by-hand flow (the original checks), 2 own-key providers against the
// stand-in, 3 point suggestions, 4 the page inside a pretend Claude host, 5 no
// storage, 6 opened from disk (file://).
const { spawn } = require('child_process'); const fs = require('fs'); const path = require('path'); const http = require('http');
const VID = process.argv[2], OTHER = process.argv[3], OUT = process.argv[4] || '/tmp/pp-out', MOTION = process.argv[5] || path.join(path.dirname(VID || '.'), 'motion.mp4');
const APP = path.resolve(__dirname, '../app'), KEY = 'TEST-KEY-NOT-REAL';
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms)); let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) passes++; else fails++; };

// ---------- stand-in provider + static server ----------
const seen = [];
function syntheticReview(prompt) {
  const m = /frames cover ([\d.]+) seconds/.exec(prompt), d = m ? parseFloat(m[1]) : 5, c = x => Math.min(x, d);
  return { boundaries: { start: 'point_start', end: 'point_end' },
    moments: [{ t0: 0, t1: c(1), tag: 'seen', text: 'Synthetic: a test pattern fills the frame.' }, { t0: c(1), t1: d, tag: 'inferred', text: 'Synthetic: nothing can be said about a ball.' }],
    outcome: { determinable: false, t: null, text: 'Synthetic: no players are visible.' },
    observations: [{ player: 'near', rubric_id: 'recovery', verdict: 'fault', t0: c(1), t1: c(2), seen: 'Synthetic: stays turned side-on after the swing.', cue: 'Hit, then back to ready' },
      { player: 'far', rubric_id: 'balance', verdict: 'good', t0: 0, t1: c(1), seen: 'Synthetic: head level and feet planted.', cue: '' }],
    not_assessed: ['Synthetic: racket angle at the moment of the hit'] };
}
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1'); let body = '';
  req.on('data', d => body += d); req.on('end', async () => {
    const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (u.pathname.startsWith('/mock/')) {
      const prov = u.pathname.split('/')[2], j = body ? JSON.parse(body) : null, h = req.headers;
      if (req.method === 'GET') {
        seen.push({ prov, list: true, url: req.url, key: h['x-api-key'] || h['x-goog-api-key'] || h.authorization || '' });
        return json(200, prov === 'gemini' ? { models: [{ name: 'models/mock-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/mock-embed', supportedGenerationMethods: ['embedContent'] }] } : { data: [{ id: 'mock-model' }, { id: 'mock-model-2' }] });
      }
      let model, prompt, images;
      if (prov === 'anthropic') { model = j.model; const c = j.messages[0].content; prompt = c.filter(x => x.type === 'text').map(x => x.text).join(''); images = c.filter(x => x.type === 'image').map(x => x.source.data); }
      else if (prov === 'gemini') { model = decodeURIComponent(u.pathname.split('/models/')[1].split(':')[0]); const p = j.contents[0].parts; prompt = p.filter(x => x.text).map(x => x.text).join(''); images = p.filter(x => x.inline_data).map(x => x.inline_data.data); }
      else { model = j.model; const c = j.messages[0].content; prompt = c.filter(x => x.type === 'text').map(x => x.text).join(''); images = c.filter(x => x.type === 'image_url').map(x => x.image_url.url.split(',')[1]); }
      seen.push({ prov, url: req.url, model, images: images.length, jpeg: images.every(d => d.startsWith('/9j/')), bytes: images.reduce((a, d) => a + d.length, 0), prompt,
        key: h['x-api-key'] || h['x-goog-api-key'] || h.authorization || '', version: h['anthropic-version'] || '', browser: h['anthropic-dangerous-direct-browser-access'] || '' });
      if (model === 'fail-401') return json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
      if (model === 'fail-429') return json(429, { error: { message: 'quota used up' } });
      if (model === 'slow') await sleep(2500);
      const text = model === 'fail-garbage' ? 'Sorry, I could not look at the frames.' : (model === 'fenced' ? 'Here is the review.\n```json\n' + JSON.stringify(syntheticReview(prompt)) + '\n```' : JSON.stringify(syntheticReview(prompt)));
      if (prov === 'anthropic') return json(200, { model, stop_reason: 'end_turn', content: [{ type: 'text', text }] });
      if (prov === 'gemini') return json(200, { modelVersion: model, candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
      return json(200, { model, choices: [{ finish_reason: 'stop', message: { content: text } }] });
    }
    const f = path.join(APP, path.normalize(u.pathname === '/' ? '/index.html' : u.pathname));
    if (!f.startsWith(APP) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'text/plain' }); res.end(fs.readFileSync(f));
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const ORIGIN = 'http://127.0.0.1:' + server.address().port, PAGE = ORIGIN + '/index.html';
  const prof = '/tmp/e2e-prof-' + Date.now();
  const ch = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--no-sandbox', '--allow-file-access-from-files', '--user-data-dir=' + prof, '--remote-debugging-port=9444', '--window-size=1200,1500', 'about:blank'], { stdio: 'ignore' });
  const finish = code => { ch.kill(); server.close(); process.exit(code); };
  try {
    await sleep(2500);
    const t = (await (await fetch('http://127.0.0.1:9444/json')).json()).find(x => x.type === 'page');
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (pend[d.id]) pend[d.id](d); };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    const downloads = fs.mkdtempSync(path.join(path.resolve(OUT), 'downloads-'));
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await send('Page.enable'); await send('DOM.enable');
    // Native confirm/prompt/alert do not exist in every host, so the app must never call them: they are trapped and counted.
    // PP_AUTO_DIALOG answers the app's own in-page dialog; __answer / __answerText choose the answer; texts are recorded in __dlg.
    const BASE_INIT = `window.__native=[];for(const n of ['confirm','prompt','alert'])window[n]=()=>{window.__native.push(n);return null};
      window.__dlg=[];window.__answer=true;window.__answerText=null;window.PP_AUTO_DIALOG=o=>{window.__dlg.push(o.text);return o.input?window.__answerText:window.__answer};`;
    let initIds = [];
    const setInit = async (...sources) => { for (const i of initIds) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: i }); initIds = []; for (const s of sources) initIds.push((await send('Page.addScriptToEvaluateOnNewDocument', { source: s })).result.identifier); };
    const ev = async e => { if (process.env.TRACE) console.log('  ev> ' + e.slice(0, 110)); const r = (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
    const go = async url => { await send('Page.navigate', { url }); await sleep(1200); };
    const shot = async n => fs.writeFileSync(OUT + '/' + n, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    const setFile = async (sel, f, wait) => { const doc = (await send('DOM.getDocument')).result.root.nodeId; const n = (await send('DOM.querySelector', { nodeId: doc, selector: sel })).result.nodeId; await send('DOM.setFileInputFiles', { files: [f], nodeId: n }); await sleep(wait); };
    const pick = f => setFile('#file', f, 3500), pickj = f => setFile('#impfile', f, 600);
    const click = sel => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
    const setv = (sel, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};return 1})()`);
    const typeIn = (sel, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    const choose = (sel, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    const txt = sel => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).innerText||''`);
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const states = () => ev(`[...document.querySelectorAll('#list .pt')].map(e=>e.innerText.replace(/\\s+/g,' '))`);
    const selPt = async i => { await ev(`document.querySelectorAll('#list .pt')[${i}].click()`); await sleep(200); };
    const until = async (expr, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(expr)) return true; await sleep(150); } return false; };
    const idle = (ms = 25000) => until(`document.getElementById('busy').hidden`, ms);
    const addPt = async (a, b) => { await setv('#s', String(a)); await setv('#e', String(b)); await click('#add'); };
    const dl = n => path.join(downloads, n), base = path.basename(VID).replace(/\.[^.]+$/, '');
    const fresh = async (...init) => { await setInit(BASE_INIT, ...init); await go(PAGE); await ev('localStorage.clear()'); await go(PAGE); };

    // =====================================================================
    console.log('--- Part 1: by-hand flow');
    await fresh();
    ok(/No model connected/.test(await txt('#modelline')) && await has('#prov') && !(await has('#key')), 'opened without a host: no model connected, provider choice offered, no key field until a provider is chosen');
    ok(/made-up notes/.test(await txt('#example')) && /1\. Recovery seen in 3 of 4 points/.test((await txt('#example')).replace(/\s+/g, ' ')), 'before a video is chosen the page shows a labelled example plan');
    await shot('app-start.png');
    await click('#add'); ok(/Choose a video first/.test(await txt('#markmsg')), 'add without a video is refused');
    await click('#suggest'); ok(/Choose a video first/.test(await txt('#markmsg')), 'suggest without a video is refused');
    await pick(VID);
    const info = await txt('#fileinfo'); ok(/new session/.test(info), 'file selected, new session: ' + info.slice(0, 90));
    ok(!(await ev(`!!document.getElementById('example').offsetParent`)), 'example is hidden once a video is loaded');
    const vs = await ev(`(()=>{const v=document.getElementById('v');return v.readyState+' '+v.videoWidth+' '+v.duration.toFixed(1)})()`);
    ok(/^[1-4] \d{3,4} \d+/.test(vs) && parseFloat(vs.split(' ')[2]) > 600, 'video loaded from selected file (readyState w dur): ' + vs);
    await ev(`(async()=>{const v=document.getElementById('v');v.muted=true;v.currentTime=100;await new Promise(r=>v.onseeked=r)})()`);
    await click('#setS');
    await ev(`(async()=>{const v=document.getElementById('v');v.currentTime=108.5;await new Promise(r=>v.onseeked=r)})()`);
    await click('#setE');
    ok((await ev(`document.getElementById('s').value`)) === '100.00' && (await ev(`document.getElementById('e').value`)) === '108.50', 'start/end taken from player time (100.00 / 108.50)');
    await click('#add'); ok((await states()).length === 1, 'point 1 added: ' + (await states())[0]);
    await addPt(50, 50.3); ok(/at least/.test(await txt('#markmsg')), 'too-short point refused');
    await addPt(90, 99999); ok(/outside the video/.test(await txt('#markmsg')), 'out-of-video point refused');
    await addPt(100, 108.5); ok(/Same bounds/.test(await txt('#markmsg')), 'duplicate refused');
    await addPt(300, 310);
    await addPt(105, 112); ok(/Overlaps/.test(await txt('#markmsg')), 'overlap allowed with warning');
    ok((await states()).length === 3, '3 points: ' + JSON.stringify(await states()));
    await selPt(0);
    ok(await ev(`document.getElementById('analyze').disabled`) && /No model is connected/.test(await txt('#analyzehint')) && await ev(`document.getElementById('manual').open`), 'with no model the Review button is off, says why, and the by-hand steps are open');
    await click('#pp'); await sleep(1500);
    const pl = await ev(`(()=>{const v=document.getElementById('v');return v.currentTime.toFixed(2)+' '+v.paused})()`);
    ok(parseFloat(pl) >= 100.5 && parseFloat(pl) <= 108.6, 'Play point advanced decoded playback inside bounds: ' + pl);
    await click('#rec');
    for (let i = 0; i < 30 && !(await ev('!!window.lastClip')); i++) await sleep(1000);
    const lc = await ev('JSON.stringify(window.lastClip)');
    ok(lc && JSON.parse(lc).size > 20000 && JSON.parse(lc).point === 1, 'clip export produced a non-empty webm for point 1: ' + lc);
    ok(await until(`/Exported point-1\\.webm/.test(document.getElementById('dmsg').innerText)`, 5000), 'export confirmation shown');
    ok(fs.existsSync(dl('point-1.webm')), 'clip file written to the download folder');
    ok(await ev(`document.getElementById('sents').disabled`), 'side-prompt send disabled until a player is selected');
    await click('input[value=near]'); ok(!(await ev(`document.getElementById('sents').disabled`)), 'side-prompt send enabled after selecting near'); await click('#sents');
    ok(/AWAITING/.test((await states())[0]), 'point 1 AWAITING after send');
    ok(/PENDING/.test(await txt('#detail')) && !(await has('#resptxt')), 'pending: no review shown');
    await setv('#resp', 'too short'); await click('#imp'); ok(/too short/.test(await txt('#dmsg')), 'short paste refused');
    await selPt(1);
    await click('#sentn'); await click('#fail'); ok(/Describe the failure/.test(await txt('#dmsg')), 'failure without text refused');
    await setv('#ftxt', 'Gemini generic error'); await click('#fail');
    ok(/FAILED/.test(await txt('#failbox')) && /No review exists/.test(await txt('#failbox')), 'failure recorded with visible no-review text');
    ok(!(await has('#retry')), 'a by-hand failure offers no automatic retry');
    ok(!!(await ev(`document.getElementById('v').src.startsWith('blob:')&&document.querySelector('#list .pt.sel').innerText`)), 'failed point stays selected and video still loaded');
    await shot('app-failed.png');
    await selPt(0);
    const resp = 'At 0:02 the near player serves short. By 0:05 a forehand rally starts, and at 0:07 the point ends on a missed backhand. At 0:30 something beyond clip.';
    await setv('#resp', resp); await click('#imp');
    ok(/COMPLETED/.test((await states())[0]), 'point 1 COMPLETED after paste');
    ok(/USER-PASTED, UNVERIFIED/.test(await txt('#srctag')), 'unverified source tag visible');
    ok((await states())[1].includes('FAILED'), 'point 2 still FAILED (no leakage)');
    ok((await states())[2].includes('DRAFT'), 'point 3 still DRAFT (no leakage)');
    ok(!(await ev(`!!document.getElementById('plan').offsetParent`)), 'a pasted response alone does not open a practice plan');
    await click('a.ts[data-t="105"]'); await sleep(900);
    const st = await ev(`document.getElementById('v').currentTime`); ok(st > 104.9 && st < 107, 'timestamp 0:05 seeks to 105s (clip start 100): ' + st.toFixed(2));
    ok((await ev(`document.querySelectorAll('#resptxt a.ts').length`)) === 3, '3 clickable timestamps; 0:30 beyond clip not linked');
    await shot('app-review.png');
    await click('input[value=far]');
    ok(/NO ADVICE SHOWN/.test(await txt('#abstain')) && !(await has('#resptxt')) && !(await txt('#detail')).includes('forehand'), 'switching to far abstains, no near text in DOM');
    await shot('app-switch-far.png');
    await click('input[value=near]'); ok(await has('#resptxt'), 'switch back restores');
    await selPt(2);
    await click('#sentn'); await setv('#resp', 'The near player serves and then wins the rally with a forehand at 0:03, ending the point cleanly. Nothing else is notable here.'); await click('#imp');
    ok(/COMPLETED/.test((await states())[2]), 'neutral response imported on point 2');
    ok(/NOT advice for the near player/.test(await txt('#scope')), 'neutral response labelled clip-level (near selected)');
    await click('input[value=far]'); ok(/NOT advice for the far player/.test(await txt('#scope')), 'neutral response labelled clip-level (far selected), not abstained');
    await click('input[value=near]');
    await selPt(0);
    await setv('#ee', '109'); await click('#eb'); await sleep(200);
    ok(/DRAFT/.test((await states())[0]) && /discarded/.test(await txt('#dmsg')), 'editing bounds discards bound response');
    await click('#sents'); await setv('#resp', resp); await click('#imp');
    await go(PAGE);
    ok(/Saved sessions/.test(await txt('#saved')), 'after reload: saved session listed, not auto-loaded: ' + (await txt('#saved')).slice(0, 80));
    ok((await states()).length === 0, 'no points shown without the file');
    await pick(OTHER);
    ok(/new session/.test(await txt('#fileinfo')) && (await states()).length === 0, 'a different file does NOT inherit points');
    await pick(VID);
    ok(/restored 3 saved points/.test(await txt('#fileinfo')), 'same file restores 3 points');
    const rs = await states(); ok(rs[0].includes('COMPLETED') && rs[1].includes('FAILED') && rs[2].includes('COMPLETED'), 'statuses persisted: ' + JSON.stringify(rs));
    ok((await ev(`document.querySelector('input[value=near]').checked`)), 'player selection persisted');
    await selPt(0);
    ok(/forehand/.test(await txt('#resptxt')), 'response restored bound to point 1');
    await ev(`(async()=>{const v=document.getElementById('v');v.currentTime=200;await new Promise(r=>v.onseeked=r);document.dispatchEvent(new KeyboardEvent('keydown',{key:'s'}));v.currentTime=205.5;await new Promise(r=>v.onseeked=r);document.dispatchEvent(new KeyboardEvent('keydown',{key:'e'}));document.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}))})()`);
    await sleep(300); ok((await states()).length === 4 && (await states()).some(x => x.includes('3:20.0 to 3:25.5')), 'keyboard s/e/a added point 200-205.5');
    await setv('#s', '1'); await ev(`document.getElementById('s').dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true}))`);
    ok((await states()).length === 4, 'shortcuts ignored while typing in a field');
    await selPt(2);
    await click('#sentn');
    await typeIn('#resp', 'half-pasted response that must not be lost');
    await typeIn('#ftxt', 'stalled for 20 minutes');
    await click('input[value=far]'); await click('input[value=near]');
    ok((await ev(`document.getElementById('resp').value`)) === 'half-pasted response that must not be lost' && (await ev(`document.getElementById('ftxt').value`)) === 'stalled for 20 minutes', 'draft survives rerender caused by player change');
    await selPt(0); await selPt(2);
    ok((await ev(`document.getElementById('resp').value`)).startsWith('half-pasted'), 'draft survives switching points');
    await go(PAGE); await pick(VID);
    await selPt(2);
    ok((await ev(`document.getElementById('resp').value`)).startsWith('half-pasted'), 'draft survives reload (autosave)');
    await selPt(1);
    await click('#rst');
    await selPt(2);
    await typeIn('#resp', 'A'.repeat(4000)); await click('#imp');
    ok(/COMPLETED/.test((await states())[2]), 'long unbroken response imported');
    ok(await ev(`document.documentElement.scrollWidth<=window.innerWidth+2&&document.getElementById('resptxt').getBoundingClientRect().right<=window.innerWidth`), '4000-char unbroken response wraps, no overflow');
    await shot('app-long-text.png');
    const sp = await ev(`(async()=>{const v=document.getElementById('v');v.pause();const b=document.getElementById('rst');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,200));return v.paused})()`);
    ok(sp, 'Space on a focused button does not start the video');
    const before = await states(), sfile = dl(base + '.pp-session.json');
    await click('#export'); await sleep(1200); ok(fs.existsSync(sfile), 'session file downloaded: ' + sfile);
    const sf = JSON.parse(fs.readFileSync(sfile, 'utf8')); ok(sf.points.length === 4 && sf.schema === 'pp-session' && sf.version === 1 && !JSON.stringify(sf).includes('blob:'), 'session file has 4 points, schema tag, version 1 (no new features used), no video bytes/urls');
    for (let i = 0; i < 4; i++) { await ev(`document.querySelector('#list .pt').click()`); await sleep(100); await click('#del'); }
    ok((await states()).length === 0, 'all points deleted');
    await pickj(sfile);
    const after = await states(); ok(JSON.stringify(after) === JSON.stringify(before), 'import restored identical point list/statuses: ' + JSON.stringify(after));
    ok((await ev(`document.querySelector('input[value=near]').checked`)), 'player restored by import');
    await selPt(0);
    ok(/forehand/.test(await txt('#resptxt')) && /UNVERIFIED/.test(await txt('#srctag')), 'response + UNVERIFIED label survive roundtrip');
    await shot('app-import-roundtrip.png');
    const bad = (n, f) => { const o = JSON.parse(JSON.stringify(sf)); f(o); const q = path.join(OUT, n + '.json'); fs.writeFileSync(q, JSON.stringify(o)); return q; };
    await pickj(bad('wrongfile', o => { o.video.size = 1; })); ok(/different file/.test(await txt('#sessmsg')) && (await states()).length === 4, 'session for a different file rejected, current points untouched');
    await pickj(bad('extra', o => { o.points[0].extra = 1; })); ok(/unknown point field/.test(await txt('#sessmsg')), 'unknown field rejected');
    await pickj(bad('fakeverified', o => { o.points[0].source = 'VERIFIED'; })); ok(/UNVERIFIED label/.test(await txt('#sessmsg')), 'removing UNVERIFIED label rejected');
    await ev(`window.__answer=false`); await pickj(sfile); ok(/cancelled/.test(await txt('#sessmsg')), 'replace-confirm declined: nothing changed');
    await shot('app-import-rejected.png');
    await selPt(0);
    const snapStates = await states();
    await ev(`window.__dlg=[]`);
    await click('#del'); ok((await states()).length === 4 && (await ev(`window.__dlg.length`)) === 1 && /pasted response/.test(await ev(`window.__dlg[0]`)), 'delete asks first and names the loss; cancel keeps the point');
    await click('#rst'); ok(/COMPLETED/.test((await states())[0]) && (await ev(`window.__dlg.length`)) === 2, 'reset of a completed point asks; cancel keeps it');
    await setv('#ee', '107'); await click('#eb'); ok(/COMPLETED/.test((await states())[0]) && (await ev(`window.__dlg.length`)) === 3, 'bounds edit on a completed point asks; cancel keeps response');
    await ev(`window.__answer=true`);
    await click('#del'); ok((await states()).length === 3 && !(await states()).some(x => x.startsWith('Point 1:')), 'confirmed delete removes the point');
    ok(!(await ev(`document.getElementById('undobtn').disabled`)), 'undo is offered');
    await click('#undobtn'); await sleep(200);
    ok(JSON.stringify(await states()) === JSON.stringify(snapStates), 'undo restores the deleted point with its status: ' + JSON.stringify(await states()));
    await selPt(0);
    ok(/forehand/.test(await txt('#resptxt')), 'undo restored the response text');
    await click('#rst'); await click('#undobtn'); await sleep(200);
    await selPt(0);
    ok(/COMPLETED/.test((await states())[0]) && /forehand/.test(await txt('#resptxt')), 'undo after confirmed reset restores the response');
    await shot('app-undo.png');
    // the real in-page dialog (no auto-answer): shows the loss, Cancel keeps, OK acts, Escape cancels
    await ev(`window.PP_AUTO_DIALOG=null`);
    await click('#del'); await sleep(200);
    ok(await ev(`document.getElementById('dlg').open`) && /pasted response/.test(await txt('#dlg-text')), 'the in-page dialog opens and names what would be lost');
    await click('#dlg-cancel'); await sleep(150); ok(!(await ev(`document.getElementById('dlg').open`)) && (await states()).length === 4, 'Cancel closes the dialog and keeps the point');
    await click('#del'); await sleep(200); await ev(`document.getElementById('dlg').dispatchEvent(new Event('cancel',{cancelable:true}))`); await sleep(150);
    ok(!(await ev(`document.getElementById('dlg').open`)) && (await states()).length === 4, 'Escape cancels too');
    await click('#del'); await sleep(200); await click('#dlg-ok'); await sleep(200); ok((await states()).length === 3, 'OK in the dialog deletes');
    await click('#undobtn'); await sleep(200);
    // practice card (cue typed into the in-page dialog)
    await click('#setcue'); await sleep(200);
    ok(await ev(`document.getElementById('dlg').open&&!document.getElementById('dlg-input').hidden`), 'the practice cue is typed into the in-page dialog');
    await setv('#dlg-input', 'My first receive landed'); await click('#dlg-ok'); await sleep(200);
    await ev(`window.PP_AUTO_DIALOG=o=>{window.__dlg.push(o.text);return o.input?window.__answerText:window.__answer}`);
    const score = async (index, value) => { await selPt(index); await choose('#practice-mark', value); };
    await score(0, 'met'); await score(1, 'missed'); await score(2, 'unclear');
    ok(/1\/2 met \(50%\).*1 unclear.*1 unmarked/.test(await txt('#tally')), 'practice tally counts only scored opportunities');
    const cardPath = dl(base + '.practice.txt');
    await click('#card'); await sleep(800);
    const card = fs.readFileSync(cardPath, 'utf8');
    ok(card.includes('My first receive landed') && card.includes('Point 1  1:40.00–1:49.00  Met cue') && card.includes('Next session:'), 'downloaded practice card contains cue, clip times and next-session tally');
    await ev(`window.__answerText='Different cue';window.__answer=false`); await click('#setcue');
    ok((await txt('#cue')) === 'My first receive landed' && /1\/2 met/.test(await txt('#tally')), 'declining cue replacement preserves observations');
    await ev(`window.__answer=true`); await click('#setcue'); await click('#undobtn');
    ok(/1\/2 met/.test(await txt('#tally')), 'undo restores practice cue and marks');
    fs.unlinkSync(sfile); await click('#export'); await sleep(800);
    ok(JSON.parse(fs.readFileSync(sfile, 'utf8')).version === 2, 'session backup with a practice card is version 2');
    await click('#setcue'); await pickj(sfile);
    ok((await txt('#cue')) === 'My first receive landed' && /1\/2 met/.test(await txt('#tally')), 'practice observations return after session-file import');

    // =====================================================================
    console.log('--- Part 2: own-key providers against the local stand-in');
    const MOCK = ORIGIN + '/mock/';
    const waitStatus = (i, re, ms) => until(`(()=>{const e=document.querySelectorAll('#list .pt')[${i}];return !!e&&${re}.test(e.innerText)})()`, ms || 25000);
    await addPt(400, 406); await addPt(420, 426.5); await addPt(440, 446);
    const N0 = (await states()).length; ok(N0 === 7, '7 points: ' + JSON.stringify(await states()));
    await selPt(4);
    await choose('#prov', 'anthropic');
    ok(await has('#key') && (await ev(`document.getElementById('base').value`)) === 'https://api.anthropic.com' && /Enter your API key/.test(await txt('#modelstate')) && await ev(`document.getElementById('analyze').disabled`), 'choosing a provider shows its address and asks for a key; Review stays off until it is complete');
    ok((await ev(`document.getElementById('key').type`)) === 'password', 'the key field is a password field');
    await typeIn('#base', 'http://example.test/api'); ok(/must start with https/.test(await txt('#modelstate')), 'a plain-http address on another machine is refused');
    await typeIn('#base', MOCK + 'anthropic'); await typeIn('#key', KEY); await typeIn('#mdl', 'mock-model');
    ok(/Ready: Anthropic/.test(await txt('#modelstate')) && !(await ev(`document.getElementById('analyze').disabled`)) && /Model: Anthropic/.test(await txt('#modelline')), 'with address, key and model set the connection is ready');
    await click('#loadmodels'); ok(await until(`document.querySelectorAll('#mdls option').length===2`, 5000), 'model list loaded into the Model box suggestions');
    // first review: the real consent dialog
    await ev(`window.PP_AUTO_DIALOG=null`);
    await click('#analyze'); await sleep(300);
    ok(await ev(`document.getElementById('dlg').open`) && /Send still frames of this point to Anthropic \(Claude\)\?/.test(await txt('#dlg-text')) && /can be recognised/.test(await txt('#dlg-text')) && /billed/.test(await txt('#dlg-text')), 'before the first send the app says what leaves the device, who can be seen, and who pays');
    await click('#dlg-cancel'); await sleep(300);
    ok(seen.filter(x => !x.list).length === 0 && /DRAFT/.test((await states())[4]) && /Nothing was sent/.test(await txt('#dmsg')), 'declining sends nothing and leaves the point a draft');
    await click('#analyze'); await sleep(300); await click('#dlg-ok');
    ok(await waitStatus(4, '/COMPLETED/'), 'point reviewed through the Anthropic-shaped stand-in: ' + (await states())[4]);
    await ev(`window.PP_AUTO_DIALOG=o=>{window.__dlg.push(o.text);return o.input?window.__answerText:window.__answer}`);
    const a1 = seen.filter(x => x.prov === 'anthropic' && !x.list)[0];
    ok(a1 && a1.key === KEY && a1.version === '2023-06-01' && a1.browser === 'true' && !a1.url.includes(KEY), 'request carried the key and version headers; the key is not in the address');
    ok(a1.images >= 1 && a1.images <= 16 && a1.jpeg && a1.bytes > 20000, `frames went as ${a1.images} JPEG sheet(s), ${Math.round(a1.bytes / 1024)} KB of base64`);
    ok(/25 frames cover 6\.0 seconds, about 0\.25 seconds apart/.test(a1.prompt) && /Return only JSON/.test(a1.prompt) && /"near" player (plays|rates)/.test(a1.prompt) === false, 'prompt states the real frame count and spacing; no player line without a hand or level');
    ok(/MODEL OUTPUT, UNVERIFIED/.test(await txt('#srctag')) && /Anthropic \(Claude\), mock-model · 25 frames about 0\.25 s apart · prompt frames-v1/.test(await txt('#runline')), 'review shows the unverified label and its run record: ' + (await txt('#runline')));
    ok(/You \(near player\)/.test(await txt('#detail')) && /Recovery/.test(await txt('.obsbox[data-side=near]')) && /stays turned side-on/.test(await txt('.obsbox[data-side=near]')) && /Not determinable from these frames/.test(await txt('#outcome')), 'structured review rendered: your notes first, outcome not determinable');
    ok(!(await has('#flags')), 'a whole-point review with no ball claims shows no form flags');
    ok((await ev(`document.querySelectorAll('#sheetsbox img').length`)) === a1.images, 'the frames that were sent can be opened and looked at');
    await click('.obsbox[data-side=near] a.ts'); await sleep(900);
    const st2 = await ev(`document.getElementById('v').currentTime`); ok(st2 > 400.9 && st2 < 403, 'an observation time plays that moment in the video: ' + st2.toFixed(2));
    ok(/^\{"boundaries"/.test(await ev(`document.getElementById('rawreply').textContent`)), 'the exact model reply is kept and shown');
    await shot('app-model-review.png');
    // second review: no second consent; plan needs a repeat
    ok(/A fault is listed only when it shows up in at least 2 different points/.test(await txt('#planintro')) && /No repeating fault/.test(await txt('#nofix')), 'one reviewed point: plan open, nothing repeats yet');
    await selPt(5); await ev(`window.__dlg=[]`); await choose('#fps', '8'); await click('#analyze');
    ok(await waitStatus(5, '/COMPLETED/') && (await ev(`window.__dlg.length`)) === 0, 'second review ran without asking again');
    const a2 = seen.filter(x => x.prov === 'anthropic' && !x.list)[1];
    ok(/frames cover 6\.5 seconds, about 0\.1[0-9] seconds apart/.test(a2.prompt) && a2.images <= 16, 'asking for 8 frames a second changes the capture: ' + /(\d+) frames cover/.exec(a2.prompt)[0]);
    const planTxt = (await txt('#planbody')).replace(/\s+/g, ' ');
    ok(/1\. Recovery seen in 2 of 2 points/.test(planTxt) && /Drill: Hit and reset\./.test(planTxt) && /generic drill/.test(planTxt) && /Confidence: low/.test(planTxt), 'a fault seen in 2 of 2 points becomes fix 1, with cue, generic drill and low confidence');
    await click('#planbody a.ev'); await sleep(900);
    ok(/Point 5:/.test(await txt('#list .pt.sel')) && (await ev(`document.getElementById('v').currentTime`)) > 400.9, 'plan evidence opens its point and plays the moment');
    await click('input[value=far]');
    ok(/For the far player/.test(await txt('#planintro')) && /Working well/.test(await txt('#planbody')) && /You \(far player\)/.test(await txt('#detail')), 'switching player rebuilds the plan and the note order for that player');
    await click('input[value=near]');
    await choose('#hand', 'left'); await choose('#level', 'beginner');
    await ev(`window.__answer=true`); await click('#planbody button.usecue');
    ok((await txt('#cue')) === 'I was back in ready stance before the next ball' && /Practice cue set from the plan/.test(await txt('#practicemsg')), 'a fix can be taken into the practice card as a countable cue');
    await shot('app-plan.png');
    // failures
    await selPt(6); await typeIn('#mdl', 'fail-401'); await click('#analyze');
    ok(await waitStatus(6, '/FAILED/') && /refused the key \(401\): invalid x-api-key/.test(await txt('#failbox')) && /No review exists/.test(await txt('#failbox')) && await has('#retry'), 'a refused key is shown as a failure with the provider reason, and no review');
    ok(!(await txt('#failbox')).includes(KEY), 'the key is not echoed in the failure');
    ok(/the "near" player plays left-handed and rates their own level as beginner/i.test(seen[seen.length - 1].prompt), 'hand and level reach the prompt once set');
    await typeIn('#mdl', 'fail-garbage'); await click('#retry');
    ok(await until(`/not with a usable review/.test((document.getElementById('failbox')||{}).innerText||'')`), 'an answer that is not a review is a failure, not a review: ' + (await txt('#failbox')).slice(0, 110));
    await typeIn('#mdl', 'fenced'); await click('#retry');
    ok(await waitStatus(6, '/COMPLETED/'), 'Try again works, and a fenced JSON reply is read');
    ok(/1\. Recovery seen in 3 of 3 points/.test((await txt('#planbody')).replace(/\s+/g, ' ')), 'plan now counts 3 of 3');
    // other provider shapes
    await addPt(460, 465); await addPt(480, 485); await addPt(500, 505); await addPt(520, 525);
    await selPt(7); await choose('#prov', 'gemini'); await typeIn('#base', MOCK + 'gemini'); await typeIn('#key', KEY); await typeIn('#mdl', 'mock-flash');
    await click('#loadmodels'); ok(await until(`document.querySelectorAll('#mdls option').length===1`, 5000), 'Gemini-shaped model list keeps only models that can generate');
    await click('#analyze');
    ok(await waitStatus(7, '/COMPLETED/') && /Google \(Gemini\), mock-flash/.test(await txt('#runline')), 'reviewed through the Gemini-shaped stand-in (a new provider asks consent once more)');
    const g1 = seen.filter(x => x.prov === 'gemini' && !x.list)[0];
    ok(g1 && g1.key === KEY && !g1.url.includes(KEY) && /models\/mock-flash:generateContent$/.test(g1.url) && g1.jpeg, 'Gemini-shaped request: key in a header, model in the path, JPEG parts');
    await selPt(8); await choose('#prov', 'openai');
    ok(/Enter the provider's base address/.test(await txt('#modelstate')), 'the generic endpoint has no default address');
    await typeIn('#base', MOCK + 'openai'); await typeIn('#mdl', 'mock-model');
    ok(/Ready: OpenAI-compatible/.test(await txt('#modelstate')), 'a local endpoint needs no key');
    await click('#analyze');
    ok(await waitStatus(8, '/COMPLETED/') && seen.filter(x => x.prov === 'openai' && !x.list)[0].key === '', 'reviewed through the OpenAI-compatible stand-in with no authorization header');
    // stop, and a point edited while its review is running
    await selPt(9); await typeIn('#mdl', 'slow'); await click('#analyze');
    ok(await until(`/waiting for OpenAI-compatible/.test(document.getElementById('busytext').innerText)`, 15000) && /REVIEWING/.test((await states())[9]) && await ev(`document.getElementById('file').disabled`), 'while a review runs the point says so and the file picker is locked');
    await click('#suggest'); ok(/Wait for the current job/.test(await txt('#markmsg')), 'a second job is refused while one is running');
    await click('#cancel'); ok(await idle() && /DRAFT/.test((await states())[9]) && /Stopped\. Nothing was saved for point/.test(await txt('#sessmsg')), 'Stop cancels the request and saves nothing');
    await click('#analyze'); await until(`/waiting for/.test(document.getElementById('busytext').innerText)`, 15000);
    await setv('#ee', '524'); await click('#eb');
    ok(await idle() && /DRAFT/.test((await states())[9]) && /changed while it was being reviewed/.test(await txt('#sessmsg')), 'an answer for bounds that changed meanwhile is thrown away, not attached to the new clip');
    // batch
    await typeIn('#mdl', 'mock-model'); await click('#analyzeall');
    ok(await until(`/^Reviewed 3 points\\./.test(document.getElementById('batchmsg').innerText)`, 40000), 'Review all confirmed points reviews the three drafts (two new, one reset earlier): ' + (await txt('#batchmsg')));
    ok((await states()).filter(x => /DRAFT/.test(x)).length === 0, 'no confirmed draft is left');
    ok((await states()).slice(4).every(x => /COMPLETED/.test(x)), 'every confirmed draft now has a review: ' + JSON.stringify((await states()).slice(4)));
    await addPt(540, 545); await addPt(560, 565); await typeIn('#mdl', 'fail-429'); await click('#analyzeall');
    ok(await until(`/Stopped early/.test(document.getElementById('batchmsg').innerText)`, 30000) && /Reviewed 0 points, 1 failed\. Stopped early: .*429.* 1 confirmed point still waiting/.test(await txt('#batchmsg')), 'a rate limit stops the batch instead of failing every point: ' + (await txt('#batchmsg')));
    ok(/FAILED/.test((await states())[11]) && /DRAFT/.test((await states())[12]), 'the first point failed, the next was not attempted');
    await typeIn('#mdl', 'mock-model');
    ok(/1\. Recovery seen in 8 of 8 points/.test((await txt('#planbody')).replace(/\s+/g, ' ')) && /Confidence: high/.test(await txt('#planbody')), 'plan counts 8 of 8 with high confidence');
    // files: session v3, report; the key stays out of all of them
    fs.unlinkSync(sfile); await click('#export'); await sleep(1000);
    const raw3 = fs.readFileSync(sfile, 'utf8'), s3 = JSON.parse(raw3);
    ok(s3.version === 3 && s3.points.filter(p => p.review).length === 8 && s3.profile.hand === 'left' && !raw3.includes(KEY) && !raw3.includes('/9j/'), 'session file is version 3 with 8 reviews and the profile; no key and no frames in it');
    await click('#report'); await sleep(1000);
    const md = fs.readFileSync(dl(base + '.review.md'), 'utf8');
    ok(/^# Ping pong point review: /.test(md) && /### 1\. Recovery \(seen in 8 of 8 points\)/.test(md) && /No coach has checked them/.test(md) && /· failed/.test(md) && !md.includes(KEY), 'report saved: plan, points, the unverified notice, no key');
    ok(!(await ev(`Object.keys(localStorage).filter(k=>k.startsWith('pp-review-v1:')).map(k=>localStorage.getItem(k)).join('')`)).includes(KEY) && !(await ev(`localStorage.getItem('pp-model-v1')`)).includes(KEY), 'by default the key is kept in memory only: not in a session, not in storage');
    await ev(`(()=>{const c=document.getElementById('remember');c.checked=true;c.dispatchEvent(new Event('change'));return 1})()`);
    ok((await ev(`localStorage.getItem('pp-model-v1')`)).includes(KEY), 'ticking Remember stores the key with the settings');
    await choose('#prov', 'anthropic'); await click('#forget');
    ok(!(await ev(`JSON.parse(localStorage.getItem('pp-model-v1')).cfg.anthropic.key`)) && /Enter your API key/.test(await txt('#modelstate')), 'Forget this key removes it from the browser and the connection is no longer ready');
    const kept = await states();
    await go(PAGE); await pick(VID);
    ok(JSON.stringify(await states()) === JSON.stringify(kept) && /restored 13 saved points/.test(await txt('#fileinfo')), 'reviews survive a reload');
    await selPt(4); ok(/MODEL OUTPUT, UNVERIFIED/.test(await txt('#srctag')) && !(await has('#sheetsbox')), 'restored review keeps its label; frames are not kept after a reload');
    for (let i = 0; i < 13; i++) { await ev(`document.querySelector('#list .pt').click()`); await sleep(60); await click('#del'); }
    await pickj(sfile);
    ok(JSON.stringify(await states()) === JSON.stringify(kept), 'version 3 session file restores every point and status');
    const bad3 = (n, f) => { const o = JSON.parse(raw3); f(o); const q = path.join(OUT, n + '.json'); fs.writeFileSync(q, JSON.stringify(o)); return q; };
    await pickj(bad3('v3-label', o => { o.points.find(p => p.review).source = 'Checked by a coach'; })); ok(/UNVERIFIED label/.test(await txt('#sessmsg')), 'a session file that drops the unverified label from a model review is rejected');
    await pickj(bad3('v3-time', o => { o.points.find(p => p.review).review.observations[0].t1 = 500; })); ok(/outside the clip/.test(await txt('#sessmsg')), 'a review whose times fall outside its clip is rejected');
    ok((await ev(`window.__native.length`)) === 0, 'parts 1 and 2 never called the browser confirm, prompt or alert');

    // =====================================================================
    console.log('--- Part 3: point suggestions from motion');
    if (!fs.existsSync(MOTION)) ok(false, 'motion video missing: ' + MOTION + ' (run scripts/make_synthetic_videos.sh)');
    else {
      await fresh(); await pick(MOTION);
      await addPt(18, 24);
      await click('#suggest');
      ok(await until(`/Scanning the video/.test(document.getElementById('busytext').innerText)||/suggested point/.test(document.getElementById('markmsg').innerText)`, 5000), 'scan started');
      ok(await idle(60000) && /Added 1 suggested point, skipped 1 that overlap/.test(await txt('#markmsg')), 'scan finished: ' + (await txt('#markmsg')).slice(0, 120));
      const sg = await states();
      ok(sg.length === 2 && /SUGGESTED/.test(sg[0]) && /DRAFT/.test(sg[1]), 'the active stretch that overlaps a hand-marked point is skipped, the other is offered: ' + JSON.stringify(sg));
      const b0 = await ev(`(()=>{const s=JSON.parse(Object.keys(localStorage).filter(k=>k.startsWith('pp-review-v1:')).map(k=>localStorage.getItem(k))[0]);return s.points[0].start+' '+s.points[0].end})()`);
      const [bs, be] = b0.split(' ').map(Number);
      ok(bs >= 2 && bs <= 5 && be >= 10.5 && be <= 13, `candidate covers the 5-11 s moving stretch with a lead-in: ${bs}-${be}`);
      ok((await ev(`document.getElementById('v').currentTime`)) < 0.5 && (await ev(`document.getElementById('v').playbackRate`)) === 1 && await ev(`document.getElementById('v').paused`), 'the player is put back where it was after the scan');
      await selPt(0);
      ok(/Suggested from motion/.test(await txt('#sugbox')) && !(await has('#analyze')) && !(await has('#manual')), 'a suggested point cannot be reviewed until its bounds are confirmed');
      await click('#confirm'); ok(/DRAFT/.test((await states())[0]) && await has('#analyze'), 'confirming turns it into an ordinary draft');
      await click('#undobtn'); ok(/SUGGESTED/.test((await states())[0]), 'undo takes the confirmation back');
      await click('#undobtn'); ok((await states()).length === 1, 'undo again removes the suggestions');
      await choose('#sens', 'high'); await click('#suggest'); await idle(60000);
      await selPt(0); await setv('#es', '4.5'); await click('#eb');
      ok(/DRAFT/.test((await states())[0]), 'trimming a suggestion confirms it');
      await shot('app-suggest.png');
    }

    // =====================================================================
    console.log('--- Part 4: inside a pretend Claude host (no key, host saves files)');
    const HOST = `window.__sample={calls:[],mode:'ok',max:5};window.__saves=[];
      (()=>{const review=${syntheticReview.toString()};
      const sample=Object.assign(async(input,opts)=>{window.__sample.calls.push({len:input.length,images:(opts.images||[]).length,types:(opts.images||[]).map(b=>b.type),sizes:(opts.images||[]).map(b=>b.size),cache:'cache' in opts?opts.cache:'default',hasSignal:!!opts.signal});
        if(window.__sample.mode!=='ok')throw {code:window.__sample.mode,message:'dev text'};
        if(opts.onText)opts.onText({text:'{',delta:'{'});
        return {text:JSON.stringify(review(input)),truncated:false,modelTierApplied:'default'}},
        {limits:async()=>({maxPromptBytes:262144,images:window.__sample.max?{maxCount:window.__sample.max,maxInputBytes:2e7,mediaTypes:['image/jpeg']}:undefined})});
      const downloads={save:async r=>{if(window.__savesDecline)throw {code:'declined',message:'no'};window.__saves.push({filename:r.filename,kind:typeof r.data==='string'?'string':'blob',size:typeof r.data==='string'?r.data.length:r.data.size});return {status:'saved'}}};
      window.claude={use:async n=>{if(window.__useDelay)await new Promise(r=>setTimeout(r,window.__useDelay));return n==='sample'&&!window.__noSample?sample:n==='downloads'&&!window.__noDownloads?downloads:null}};})();`;
    await fresh(HOST); await sleep(300);
    ok(/Connected: Claude, built into this page/.test(await txt('#modelstate')) && !(await has('#prov')) && !(await has('#key')) && /Model: Claude \(built into this page\)/.test(await txt('#modelline')), 'in a host the page uses Claude directly and shows no provider or key fields');
    await pick(VID); await click('input[value=near]'); await addPt(100, 108); await addPt(130, 136);
    await selPt(0); await ev(`window.__dlg=[]`); await click('#analyze');
    ok(await waitStatus(0, '/COMPLETED/') && /uses your own Claude account/.test(await ev(`window.__dlg[0]`)), 'reviewed by the host Claude after the footage notice');
    const c0 = await ev(`JSON.stringify(window.__sample.calls[0])`), cj = JSON.parse(c0);
    ok(cj.images >= 1 && cj.images <= 5 && cj.types.every(t => t === 'image/jpeg') && cj.sizes.every(s => s > 5000) && cj.hasSignal && cj.cache === 'default', 'frames passed as JPEG blobs within the host image limit: ' + c0.slice(0, 160));
    ok(/Claude \(built into this page\), Claude default tier · \d+ frames/.test(await txt('#runline')), 'run record names the host Claude: ' + (await txt('#runline')));
    await click('#reanalyze'); await sleep(200);
    ok(await until(`window.__sample.calls.length===2`) && await idle() && (await ev(`window.__sample.calls[1].cache`)) === false && /COMPLETED/.test((await states())[0]), 'Review again asks for a fresh answer instead of a cached one');
    // a call that fails is recorded on the point; Try again must not be answered from the host's five-minute store
    await ev(`window.__sample.mode='upstream_error'`); await selPt(1); await click('#analyze');
    ok(await waitStatus(1, '/FAILED/') && /could not answer \(upstream_error\)/.test(await txt('#failbox')), 'a failed host call is recorded on the point with its reason: ' + (await txt('#failbox')).slice(0, 90));
    await ev(`window.__sample.mode='ok'`); await click('#retry');
    ok(await waitStatus(1, '/COMPLETED/') && (await ev(`window.__sample.calls[window.__sample.calls.length-1].cache`)) === false, 'Try again asks for a fresh answer and succeeds');
    // the viewer declines: Claude is off for this view, the page does not ask again, and nothing is recorded on the point
    await addPt(150, 156); await ev(`window.__sample.mode='not_granted'`); const nCalls = await ev(`window.__sample.calls.length`); await click('#analyzeall');
    ok(await until(`/Stopped early/.test(document.getElementById('batchmsg').innerText)`) && /was not allowed for this page, so nothing was sent/.test(await txt('#batchmsg')) && !/failed/.test(await txt('#batchmsg')), 'declining the host permission stops the batch with a plain reason: ' + (await txt('#batchmsg')));
    ok(/DRAFT/.test((await states())[2]) && /off until you reload this page/.test(await txt('#modelstate')) && /No model connected/.test(await txt('#modelline')) && await ev(`document.getElementById('analyzeall').disabled`), 'after a decline the point is untouched and Claude is off for this view');
    await selPt(2); ok(await ev(`document.getElementById('analyze').disabled`) && /Reload the page to be asked again/.test(await txt('#analyzehint')), 'the review button is off and says how to be asked again');
    await selPt(0); ok(await ev(`document.getElementById('reanalyze').disabled`) && (await ev(`window.__sample.calls.length`)) === nCalls + 1, 'the page does not ask Claude again in this view');
    await click('#export'); await sleep(300); await click('#report'); await sleep(300);
    const saves = JSON.parse(await ev(`JSON.stringify(window.__saves)`));
    ok(saves.length === 2 && saves[0].filename === base + '.pp-session.json' && saves[1].filename === base + '.review.md' && saves.every(s => s.kind === 'string' && s.size > 500), 'files are handed to the host to save: ' + saves.map(s => s.filename).join(', '));
    await ev(`window.__savesDecline=true`); await click('#export'); await sleep(300); ok(/was not saved/.test(await txt('#sessmsg')), 'declining the host save is reported, not hidden');
    ok((await ev(`window.__native.length`)) === 0, 'the host run never called confirm, prompt or alert');
    await shot('app-host.png');
    // a host that cannot save files: the text is shown for copying
    await setInit(BASE_INIT, HOST, `window.__noDownloads=true;`); await go(PAGE); await sleep(300); await pick(VID);
    await ev(`window.PP_AUTO_DIALOG=null`); await click('#report'); await sleep(300);
    ok(await ev(`document.getElementById('dlg').open&&!document.getElementById('dlg-copy').hidden`) && /^# Ping pong point review/.test(await ev(`document.getElementById('dlg-copy').value`)), 'where files cannot be saved the report is shown for copying');
    await click('#dlg-ok'); await sleep(150);
    // a host that can ask Claude but cannot send images
    await setInit(BASE_INIT, HOST, `window.__sample.max=0;`); await go(PAGE); await sleep(300);
    ok(/cannot send it images/.test(await txt('#modelstate')) && /No model connected/.test(await txt('#modelline')), 'a view that cannot send images says so and offers the by-hand steps');
    // a host that answers late, and a host view with no Claude at all
    await setInit(BASE_INIT, HOST, `window.__useDelay=4000;`); await go(PAGE);
    ok(/Checking whether Claude is available/.test(await txt('#modelstate')) && !(await has('#prov')), 'while the host has not answered, the page says it is checking and shows no key fields');
    ok(await until(`/Connected: Claude/.test(document.getElementById('modelstate').innerText)`, 8000), 'and it connects when the host answers');
    await setInit(BASE_INIT, HOST, `window.__noSample=true;`); await go(PAGE); await sleep(300);
    ok(/Claude is not available in this view/.test(await txt('#modelstate')) && !(await has('#prov')) && !(await has('#key')), 'a host view without Claude says so and still shows no key fields');
    // phone width, with a review and plan on screen
    await setInit(BASE_INIT, HOST); await go(PAGE); await sleep(300); await pick(VID); await selPt(0);
    await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 1800, deviceScaleFactor: 1, mobile: true }); await sleep(500);
    ok(await ev(`document.documentElement.scrollWidth<=window.innerWidth+2`), 'phone width (412 px): no sideways scroll with a review and plan on screen');
    await shot('app-mobile.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 820, deviceScaleFactor: 1, mobile: true }); await sleep(300);
    await ev(`document.getElementById('plan').scrollIntoView({block:'start'})`); await sleep(400);
    const vr = JSON.parse(await ev(`JSON.stringify((r=>({top:r.top,bottom:r.bottom,h:innerHeight,scrolled:scrollY}))(document.getElementById('v').getBoundingClientRect()))`));
    ok(vr.scrolled > 600 && vr.top >= 0 && vr.top < 20 && vr.bottom < vr.h * 0.5, 'on a phone the player stays pinned at the top while the plan is on screen: ' + JSON.stringify(vr));
    await click('#planbody a.ev'); await sleep(700);
    ok((await ev(`document.getElementById('v').getBoundingClientRect().top`)) >= 0 && (await ev(`document.getElementById('v').currentTime`)) > 100, 'tapping evidence plays it in the pinned player');
    await shot('app-mobile-review.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 1800, deviceScaleFactor: 1, mobile: true }); await sleep(300);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await sleep(300);
    ok(/^rgb\((1[0-9]|2[0-9]), /.test(await ev(`getComputedStyle(document.body).backgroundColor`)), 'dark theme applies: ' + (await ev(`getComputedStyle(document.body).backgroundColor`)));
    await shot('app-mobile-dark.png');
    await send('Emulation.setEmulatedMedia', { features: [] }); await send('Emulation.clearDeviceMetricsOverride');

    // =====================================================================
    console.log('--- Part 5: storage that fails');
    await ev(`(()=>{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith('pp-review-v1:'))localStorage.setItem(k,'{bad')}})()`);
    await setInit(BASE_INIT); await go(PAGE); await pick(VID);
    ok(/unreadable/.test(await txt('#fileinfo')) && (await states()).length === 0, 'corrupt saved data is reported and ignored');
    await setInit(BASE_INIT, `Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError')}});`); await go(PAGE);
    ok(/not letting the page save/.test(await txt('#storemsg')), 'with storage blocked the page still loads and says work will not be kept');
    await pick(VID); await addPt(10, 15);
    ok((await states()).length === 1 && /not saving the session/.test(await txt('#storemsg')), 'marking still works without storage, with a warning to save a session file');

    // =====================================================================
    console.log('--- Part 6: opened from disk (file://)');
    await setInit(BASE_INIT, HOST); await go('file://' + path.join(APP, 'index.html')); await sleep(300); await pick(OTHER); await addPt(2, 8);
    await selPt(0); await click('#analyze');
    ok(await waitStatus(0, '/COMPLETED/') && (await ev(`window.__sample.calls[0].sizes.every(s=>s>5000)`)), 'from file:// the frames can still be captured and encoded (canvas not blocked)');
    ok((await ev(`window.__native.length`)) === 0, 'no native dialog there either');

    console.log((fails ? 'FAILURES: ' + fails : 'ALL PASSED') + ' (' + passes + ' passed)'); finish(fails ? 1 : 0);
  } catch (e) { console.log('ERR', e.message); console.log('(' + passes + ' passed, ' + fails + ' failed before the error)'); finish(2); }
})();
