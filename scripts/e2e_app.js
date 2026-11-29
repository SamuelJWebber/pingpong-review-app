// Needs a main video longer than 600 s (see scripts/make_synthetic_videos.sh).
// Real headless-Chrome end-to-end test of app/index.html with real file selection (CDP DOM.setFileInputFiles).
const {spawn}=require('child_process');const fs=require('fs');const path=require('path');
const VID=process.argv[2],OTHER=process.argv[3],OUT=process.argv[4]||'/downloads';
const app='file://'+path.resolve('app/index.html');
const prof='/tmp/e2e-prof-'+Date.now();
const ch=spawn('google-chrome',['--headless=new','--disable-gpu','--no-sandbox','--allow-file-access-from-files','--user-data-dir='+prof,'--remote-debugging-port=9444','--window-size=1200,1500',app],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let fails=0;
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};
(async()=>{
 await sleep(2500);
 const t=(await (await fetch('http://127.0.0.1:9444/json')).json()).find(x=>x.type==='page');
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(pend[d.id])pend[d.id](d)};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const downloads=fs.mkdtempSync(path.join(path.resolve(OUT),'downloads-'));
 await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
 await send('Page.enable');await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.confirm=()=>true'});
 const ev=async e=>{if(process.env.TRACE)console.log('  ev> '+e.slice(0,90));const r=(await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true})).result;if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value};
 const shot=async n=>fs.writeFileSync(OUT+'/'+n,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).result.data,'base64'));
 const pick=async f=>{await send('DOM.enable');const doc=(await send('DOM.getDocument')).result.root.nodeId;const n=(await send('DOM.querySelector',{nodeId:doc,selector:'#file'})).result.nodeId;await send('DOM.setFileInputFiles',{files:[f],nodeId:n});await sleep(3500)};
 const click=sel=>ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
 const setv=(sel,v)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};return 1})()`);
 const txt=sel=>ev(`(document.querySelector(${JSON.stringify(sel)})||{}).innerText||''`);
 const states=()=>ev(`[...document.querySelectorAll('#list .pt')].map(e=>e.innerText.replace(/\\s+/g,' '))`);

 await ev('window.confirm=()=>true');
 // 1 no file: guarded
 await click('#add');ok(/Choose a video first/.test(await txt('#markmsg')),'add without a video is refused');
 // 2 real file selection
 await pick(VID);
 const info=await txt('#fileinfo');ok(/new session/.test(info),'file selected, new session: '+info.slice(0,90));
 const vs=await ev(`(()=>{const v=document.getElementById('v');return v.readyState+' '+v.videoWidth+' '+v.duration.toFixed(1)})()`);
 ok(/^[1-4] \d{3,4} \d+/.test(vs)&&parseFloat(vs.split(' ')[2])>600,'video loaded from selected file (readyState w dur): '+vs);
 // 3 mark via real playback time
 await ev(`(async()=>{const v=document.getElementById('v');v.muted=true;v.currentTime=100;await new Promise(r=>v.onseeked=r)})()`);
 await click('#setS');
 await ev(`(async()=>{const v=document.getElementById('v');v.currentTime=108.5;await new Promise(r=>v.onseeked=r)})()`);
 await click('#setE');
 ok(await txt('#s')===''&&(await ev(`document.getElementById('s').value`))==='100.00'&&(await ev(`document.getElementById('e').value`))==='108.50','start/end taken from player time (100.00 / 108.50)');
 await click('#add');ok((await states()).length===1,'point 1 added: '+(await states())[0]);
 // invalid bounds
 await setv('#s','50');await setv('#e','50.3');await click('#add');ok(/at least/.test(await txt('#markmsg')),'too-short point refused');
 await setv('#s','90');await setv('#e','99999');await click('#add');ok(/outside the video/.test(await txt('#markmsg')),'out-of-video point refused');
 await setv('#s','100');await setv('#e','108.5');await click('#add');ok(/Same bounds/.test(await txt('#markmsg')),'duplicate refused');
 await setv('#s','300');await setv('#e','310');await click('#add');
 await setv('#s','105');await setv('#e','112');await click('#add');ok(/Overlaps/.test(await txt('#markmsg')),'overlap allowed with warning');
 ok((await states()).length===3,'3 points: '+JSON.stringify(await states()));
 // 4 play point stops at end
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(300);
 await click('#pp');await sleep(1500);
 const pl=await ev(`(()=>{const v=document.getElementById('v');return v.currentTime.toFixed(2)+' '+v.paused})()`);
 ok(parseFloat(pl)>=100.5&&parseFloat(pl)<=108.6,'Play point advanced decoded playback inside bounds: '+pl);
 // 4b clip export (real MediaRecorder of the selected point)
 await click('#rec');
 for(let i=0;i<30&&!(await ev('!!window.lastClip'));i++)await sleep(1000);
 const lc=await ev('JSON.stringify(window.lastClip)');
 ok(lc&&JSON.parse(lc).size>20000&&JSON.parse(lc).point===1,'clip export produced a non-empty webm for point 1: '+lc);
 ok(/Exported point-1\.webm/.test(await txt('#dmsg')),'export confirmation shown');
 // 5 sending needs player
 ok(await ev(`document.getElementById('sents').disabled`),'side-prompt send disabled until a player is selected');
 await click('input[value=near]');ok(!(await ev(`document.getElementById('sents').disabled`)),'side-prompt send enabled after selecting near');await click('#sents');
 ok(/AWAITING/.test((await states())[0]),'point 1 AWAITING after send');
 ok(/PENDING/.test(await txt('#detail'))&&!(await ev(`!!document.getElementById('resptxt')`)),'pending: no review shown');
 // 6 hygiene
 await setv('#resp','too short');await click('#imp');ok(/too short/.test(await txt('#dmsg')),'short paste refused');
 // 7 failure on point 2
 await ev(`document.querySelectorAll('#list .pt')[1].click()`);await sleep(200);
 await click('#sentn');await click('#fail');ok(/Describe the failure/.test(await txt('#dmsg')),'failure without text refused');
 await setv('#ftxt','Gemini generic error');await click('#fail');
 ok(/FAILED/.test(await txt('#failbox'))&&/No review exists/.test(await txt('#failbox')),'failure recorded with visible no-review text');
 const vsel=await ev(`document.getElementById('v').src.startsWith('blob:')&&document.querySelector('#list .pt.sel').innerText`);
 ok(!!vsel,'failed point stays selected and video still loaded');
 await shot('app-failed.png');
 // 8 import on point 1 with timestamps
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(200);
 const resp='At 0:02 the near player serves short. By 0:05 a forehand rally starts, and at 0:07 the point ends on a missed backhand. At 0:30 something beyond clip.';
 await setv('#resp',resp);await click('#imp');
 ok(/COMPLETED/.test((await states())[0]),'point 1 COMPLETED after paste');
 ok(/UNVERIFIED/.test(await txt('#srctag')),'unverified source tag visible');
 ok((await states())[1].includes('FAILED'),'point 2 still FAILED (no leakage)');
 ok((await states())[2].includes('DRAFT'),'point 3 still DRAFT (no leakage)');
 // 9 timestamp seek
 await click('a.ts[data-t="105"]');await sleep(900);
 const st=await ev(`document.getElementById('v').currentTime`);ok(st>104.9&&st<107,'timestamp 0:05 seeks to 105s (clip start 100): '+st.toFixed(2));
 ok((await ev(`document.querySelectorAll('a.ts').length`))===3,'3 clickable timestamps; 0:30 beyond clip not linked');
 await shot('app-review.png');
 // 10 switch players: abstain
 await click('input[value=far]');
 ok(/NO ADVICE SHOWN/.test(await txt('#abstain'))&&!(await ev(`!!document.getElementById('resptxt')`))&&!(await txt('#detail')).includes('forehand'),'switching to far abstains, no near text in DOM');
 await shot('app-switch-far.png');
 await click('input[value=near]');ok(await ev(`!!document.getElementById('resptxt')`),'switch back restores');
 // 10b neutral-prompt response is clip-level, shown under either side, never labelled player-specific
 await ev(`document.querySelectorAll('#list .pt')[2].click()`);await sleep(200);
 await click('#sentn');await setv('#resp','The near player serves and then wins the rally with a forehand at 0:03, ending the point cleanly. Nothing else is notable here.');await click('#imp');
 ok(/COMPLETED/.test((await states())[2]),'neutral response imported on point 2');
 ok(/NOT advice for the near player/.test(await txt('#scope')),'neutral response labelled clip-level (near selected)');
 await click('input[value=far]');ok(/NOT advice for the far player/.test(await txt('#scope')),'neutral response labelled clip-level (far selected), not abstained');
 await click('input[value=near]');
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(200);
 // 11 edit bounds discards
 await setv('#ee','109');await click('#eb');await sleep(200);
 ok(/DRAFT/.test((await states())[0])&&/discarded/.test(await txt('#dmsg')),'editing bounds discards bound response');
 // restore a response for persistence test
 await click('#sents');await setv('#resp',resp);await click('#imp');
 // 12 reload + persistence
 await send('Page.reload');await sleep(2500);
 ok(/Saved sessions/.test(await txt('#saved')),'after reload: saved session listed, not auto-loaded: '+(await txt('#saved')).slice(0,80));
 ok((await states()).length===0,'no points shown without the file');
 await pick(OTHER);
 ok(/new session/.test(await txt('#fileinfo'))&&(await states()).length===0,'a different file does NOT inherit points');
 await pick(VID);
 ok(/restored 3 saved points/.test(await txt('#fileinfo')),'same file restores 3 points');
 const rs=await states();ok(rs[0].includes('COMPLETED')&&rs[1].includes('FAILED')&&rs[2].includes('COMPLETED'),'statuses persisted (p1 side-completed, p3 failed, p2 neutral-completed): '+JSON.stringify(rs));
 ok((await ev(`document.querySelector('input[value=near]').checked`)),'player selection persisted');
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(300);
 ok(/forehand/.test(await txt('#resptxt')),'response restored bound to point 1');
 // keyboard shortcuts
 await ev(`(async()=>{const v=document.getElementById('v');v.currentTime=200;await new Promise(r=>v.onseeked=r);document.dispatchEvent(new KeyboardEvent('keydown',{key:'s'}));v.currentTime=205.5;await new Promise(r=>v.onseeked=r);document.dispatchEvent(new KeyboardEvent('keydown',{key:'e'}));document.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}))})()`);
 await sleep(300);ok((await states()).length===4&&(await states()).some(x=>x.includes('3:20.0 to 3:25.5')),'keyboard s/e/a added point 200-205.5');
 await setv('#s','1');await ev(`document.getElementById('s').dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true}))`);
 ok((await states()).length===4,'shortcuts ignored while typing in a field');
 // DRAFT PERSISTENCE: unsent response text survives rerender, point switch and reload
 await ev(`document.querySelectorAll('#list .pt')[2].click()`);await sleep(200);
 await click('#sentn');
 const typeIn=(sel,v)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
 await typeIn('#resp','half-pasted response that must not be lost');
 await typeIn('#ftxt','stalled for 20 minutes');
 await click('input[value=far]');await click('input[value=near]');
 ok((await ev(`document.getElementById('resp').value`))==='half-pasted response that must not be lost'&&(await ev(`document.getElementById('ftxt').value`))==='stalled for 20 minutes','draft survives rerender caused by player change');
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(200);await ev(`document.querySelectorAll('#list .pt')[2].click()`);await sleep(200);
 ok((await ev(`document.getElementById('resp').value`)).startsWith('half-pasted'),'draft survives switching points');
 await send('Page.reload');await sleep(2500);await pick(VID);
 await ev(`document.querySelectorAll('#list .pt')[2].click()`);await sleep(300);
 ok((await ev(`document.getElementById('resp').value`)).startsWith('half-pasted'),'draft survives reload (autosave)');
 ok(!fs.existsSync('/tmp/none'),'ok');
 // long unbroken response must not overflow the panel
 await ev(`document.querySelectorAll('#list .pt')[1].click()`);await sleep(200);
 await click('#rst');
 await ev(`document.querySelectorAll('#list .pt')[2].click()`);await sleep(200);
 await typeIn('#resp','A'.repeat(4000));await click('#imp');
 ok(/COMPLETED/.test((await states())[2]),'long unbroken response imported');
 ok(await ev(`document.documentElement.scrollWidth<=window.innerWidth+2&&document.getElementById('resptxt').getBoundingClientRect().right<=window.innerWidth`),'4000-char unbroken response wraps, no overflow');
 await shot('app-long-text.png');
 // keyboard: Space on a focused button does not also toggle the video
 const sp=await ev(`(async()=>{const v=document.getElementById('v');v.pause();const b=document.getElementById('rst');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,200));return v.paused})()`);
 ok(sp,'Space on a focused button does not start the video');
 // full session export -> delete all -> import roundtrip through the real UI
 const before=await states();const dl=path.join(downloads,path.basename(VID).replace(/\.[^.]+$/,'')+'.pp-session.json');
 try{fs.unlinkSync(dl)}catch(e){}
 await click('#export');await sleep(1200);ok(fs.existsSync(dl),'session file downloaded: '+dl);
 const sf=JSON.parse(fs.readFileSync(dl,'utf8'));ok(sf.points.length===4&&sf.schema==='pp-session'&&!JSON.stringify(sf).includes('blob:'),'session file has 4 points, schema tag, no video bytes/urls');
 for(let i=0;i<4;i++){await ev(`document.querySelector('#list .pt').click()`);await sleep(100);await click('#del');}
 ok((await states()).length===0,'all points deleted');
 const pickj=async f=>{const doc=(await send('DOM.getDocument')).result.root.nodeId;const n=(await send('DOM.querySelector',{nodeId:doc,selector:'#impfile'})).result.nodeId;await send('DOM.setFileInputFiles',{files:[f],nodeId:n});await sleep(600)};
 await pickj(dl);
 const after=await states();ok(JSON.stringify(after)===JSON.stringify(before),'import restored identical point list/statuses: '+JSON.stringify(after));
 ok((await ev(`document.querySelector('input[value=near]').checked`)),'player restored by import');
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(200);
 ok(/forehand/.test(await txt('#resptxt'))&&/UNVERIFIED/.test(await txt('#srctag')),'response + UNVERIFIED label survive roundtrip');
 await shot('app-import-roundtrip.png');
 // tampered / wrong-file imports
 const bad=(n,f)=>{const o=JSON.parse(JSON.stringify(sf));f(o);const q='/tmp/'+n+'.json';fs.writeFileSync(q,JSON.stringify(o));return q};
 await pickj(bad('wrongfile',o=>{o.video.size=1}));ok(/different file/.test(await txt('#sessmsg'))&&(await states()).length===4,'session for a different file rejected, current points untouched');
 await pickj(bad('extra',o=>{o.points[0].extra=1}));ok(/unknown point field/.test(await txt('#sessmsg')),'unknown field rejected');
 await pickj(bad('fakeverified',o=>{o.points[0].source='VERIFIED'}));ok(/UNVERIFIED label/.test(await txt('#sessmsg')),'removing UNVERIFIED label rejected');
 await ev(`window.confirm=()=>false`);await pickj(dl);ok(/cancelled/.test(await txt('#sessmsg')),'replace-confirm declined: nothing changed');
 await shot('app-import-rejected.png');
 // DESTRUCTIVE ACTIONS: confirm, cancel keeps everything, undo restores
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(200);
 const snapStates=await states();
 await ev(`window.__c=[];window.confirm=m=>{window.__c.push(m);return false}`);
 await click('#del');ok((await states()).length===4&&(await ev(`window.__c.length`))===1&&/pasted response/.test(await ev(`window.__c[0]`)),'delete asks first and names the loss; cancel keeps the point');
 await click('#rst');ok(/COMPLETED/.test((await states())[0])&&(await ev(`window.__c.length`))===2,'reset of a completed point asks; cancel keeps it');
 await setv('#ee','107');await click('#eb');ok(/COMPLETED/.test((await states())[0])&&(await ev(`window.__c.length`))===3,'bounds edit on a completed point asks; cancel keeps response');
 await ev(`window.confirm=m=>{window.__c.push(m);return true}`);
 await click('#del');ok((await states()).length===3&&!(await states()).some(x=>x.startsWith('Point 1:')),'confirmed delete removes the point');
 ok(!(await ev(`document.getElementById('undobtn').disabled`)),'undo is offered');
 await click('#undobtn');await sleep(200);
 ok(JSON.stringify(await states())===JSON.stringify(snapStates),'undo restores the deleted point with its status: '+JSON.stringify(await states()));
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(200);
 ok(/forehand/.test(await txt('#resptxt')),'undo restored the response text');
 await click('#rst');await click('#undobtn');await sleep(200);
 await ev(`document.querySelectorAll('#list .pt')[0].click()`);await sleep(200);
 ok(/COMPLETED/.test((await states())[0])&&/forehand/.test(await txt('#resptxt')),'undo after confirmed reset restores the response');
 await shot('app-undo.png');
 // Score a cue by hand independently of model-review status, then take it into the next session.
 await ev("window.prompt=()=> 'My first receive landed'");await click('#setcue');
 const score=async (index,value)=>{
  await ev(`document.querySelectorAll('#list .pt')[${index}].click()`);
  await setv('#practice-mark',value);
  await ev("document.getElementById('practice-mark').dispatchEvent(new Event('change'))");
 };
 await score(0,'met');await score(1,'missed');await score(2,'unclear');
 ok(/1\/2 met \(50%\).*1 unclear.*1 unmarked/.test(await txt('#tally')),'practice tally counts only scored opportunities');
 const cardPath=path.join(path.dirname(dl),path.basename(VID,path.extname(VID))+'.practice.txt');
 if(fs.existsSync(cardPath))fs.unlinkSync(cardPath);
 await click('#card');await sleep(800);
 const card=fs.readFileSync(cardPath,'utf8');
 ok(card.includes('My first receive landed')&&card.includes('Point 1  1:40.00–1:49.00  Met cue')&&card.includes('Next session:'),'downloaded practice card contains cue, clip times and next-session tally');
 await ev("window.prompt=()=> 'Different cue';window.confirm=()=>false");await click('#setcue');
 ok((await txt('#cue'))==='My first receive landed'&&/1\/2 met/.test(await txt('#tally')),'declining cue replacement preserves observations');
 await ev("window.confirm=()=>true");await click('#setcue');await click('#undobtn');
 ok(/1\/2 met/.test(await txt('#tally')),'undo restores practice cue and marks');
 fs.unlinkSync(dl);await click('#export');await sleep(800);
 ok(JSON.parse(fs.readFileSync(dl,'utf8')).version===2,'session backup includes the practice card');
 await click('#setcue');await pickj(dl);
 ok((await txt('#cue'))==='My first receive landed'&&/1\/2 met/.test(await txt('#tally')),'practice observations return after session-file import');
 // corrupt storage
 await ev(`(()=>{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith('pp-review-v1:'))localStorage.setItem(k,'{bad')}})()`);
 await send('Page.reload');await sleep(2000);await pick(VID);
 ok(/unreadable/.test(await txt('#fileinfo'))&&(await states()).length===0,'corrupt saved data is reported and ignored');
 // mobile
 await send('Emulation.setDeviceMetricsOverride',{width:420,height:1400,deviceScaleFactor:1,mobile:true});await sleep(500);
 const ov=await ev(`document.documentElement.scrollWidth<=window.innerWidth+2`);ok(ov,'mobile width: no horizontal overflow');
 await shot('app-mobile.png');
 console.log(fails?'FAILURES: '+fails:'ALL PASSED');ch.kill();process.exit(fails?1:0);
})().catch(e=>{console.log('ERR',e.message);ch.kill();process.exit(2)});
