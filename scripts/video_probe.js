const {spawn}=require('child_process');const fs=require('fs');
const ch=spawn('google-chrome',['--headless=new','--disable-gpu','--no-sandbox','--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=9333','--window-size=1000,1250','file:///tmp/review_real3.html'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 await sleep(2500);
 const tabs=await (await fetch('http://127.0.0.1:9333/json')).json();
 const t=tabs.find(x=>x.type==='page');
 const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(pend[d.id])pend[d.id](d)};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>(await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true})).result.result.value;
 console.log('ready',await ev("document.getElementById('ptv').readyState+' '+document.getElementById('ptv').videoWidth"));
 // click marker button: smash
 console.log('click',await ev("(()=>{const b=[...document.querySelectorAll('#marks button')].find(x=>x.textContent.includes('smash'));b.click();return b.textContent})()"));
 await sleep(1200);
 console.log('seek',await ev(`(async()=>{const v=document.getElementById('ptv');const c=document.createElement('canvas');c.width=64;c.height=36;const x=c.getContext('2d');x.drawImage(v,0,0,64,36);const d=x.getImageData(0,0,64,36).data;let s=0,mx=0;for(let i=0;i<d.length;i+=4){const l=d[i]+d[i+1]+d[i+2];s+=l;}return 't='+v.currentTime.toFixed(2)+' meanRGB='+(s/(64*36*3)).toFixed(1)+' paused='+v.paused})()`));
 let shot=await send('Page.captureScreenshot',{format:'png'});
 fs.writeFileSync('/downloads/review-seek-smash.png',Buffer.from(shot.result.data,'base64'));
 // playback advance
 console.log('play',await ev(`(async()=>{const v=document.getElementById('ptv');v.currentTime=0.2;await new Promise(r=>setTimeout(r,500));const t0=v.currentTime;await v.play();await new Promise(r=>setTimeout(r,1500));return 't0='+t0.toFixed(2)+' t1='+v.currentTime.toFixed(2)+' paused='+v.paused})()`));
 shot=await send('Page.captureScreenshot',{format:'png'});
 fs.writeFileSync('/downloads/review-playing.png',Buffer.from(shot.result.data,'base64'));
 ch.kill();process.exit(0);
})();
