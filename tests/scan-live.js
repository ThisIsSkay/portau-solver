// Live capture and picture handling: blocked storage, two starts at once, restarting, an upload during live, a
// resized window, a board correction kept when a hand card is corrected, and a tiny picture.
// Needs Playwright: node tests/scan-live.js   (SHOT=table.png adds the board-correction check)
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const url='file://'+path.resolve(__dirname,'..','index.html');
(async()=>{const b=await chromium.launch();const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);const errs=[];
const page=async init=>{const p=await b.newPage();p.on('pageerror',e=>errs.push(e.message));if(init)await p.addInitScript(init);await p.goto(url);return p};
// storage that throws (blocked by the browser): the scanner still starts, at the default speed
{const p=await page(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError')}}));
 const r=await p.evaluate(()=>[!!window.PortauScanUI,typeof document.getElementById('scFile').onchange,document.getElementById('scRate').value]);
 ok(r[0]&&r[1]==='function'&&r[2]==='100','storage blocked: the scanner still starts at 10 scans/s ('+r.join(', ')+')');await p.close();errs.length=0}
// Live scan pressed twice before the browser answers: Stop ends every capture and timer
{const p=await page();const r=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=64;c.height=36;const streams=[];
   const draw=setInterval(()=>c.getContext('2d').fillRect(0,0,5,5),30);
   navigator.mediaDevices.getDisplayMedia=async()=>{await new Promise(r=>setTimeout(r,50));const s=c.captureStream(30);streams.push(s);return s};
   const si=window.setInterval,live=new Set();window.setInterval=(f,t)=>{const id=si(f,t);live.add(id);return id};
   const ci=window.clearInterval;window.clearInterval=id=>{live.delete(id);ci(id)};
   await Promise.all([document.getElementById('scLive').onclick(),document.getElementById('scLive').onclick()]);
   document.getElementById('scStop').click();clearInterval(draw);await new Promise(r=>setTimeout(r,100));
   const states=streams.map(s=>s.getTracks()[0].readyState);streams.forEach(s=>s.getTracks().forEach(t=>t.stop()));return {states,timers:live.size}});
 ok(r.states.every(s=>s==='ended')&&r.timers===0,'two starts at once: Stop ends every capture ('+r.states.join(', ')+') and timer ('+r.timers+' left)');await p.close()}
// live with reads stubbed: restart after Stop shows the new hand; an upload during live is replaced by the next live read
const liveStub=`(()=>{const S=PortauScan;let cur=null;S.read=()=>({...JSON.parse(JSON.stringify(cur)),pose:{k:1},boxes:[]});
   window.mk=(board,h0,turn,sc)=>({board,hands:[h0,[4,5,8,9]],turn,scores:sc,turnScore:0.7});window.setRead=r=>{cur=r};
   const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');let n=0;
   window.paint=setInterval(()=>{x.fillStyle='rgb('+(n++%255)+',0,0)';x.fillRect(0,0,320,180)},20);
   navigator.mediaDevices.getDisplayMedia=async()=>c.captureStream(30);
   window.st=()=>JSON.parse(localStorage.portau_state_v1);window.wait=ms=>new Promise(r=>setTimeout(r,ms));window.E=Array(13).fill(0);
   // on file:// the search runs on the page and can hold it for its 2.5 s budget, and a capture takes a moment to start:
   // wait for the expected value (up to 10 s) rather than a fixed time
   window.until=async f=>{const t=Date.now();while(Date.now()-t<10000&&!f())await wait(100)};
   window.upload=async r=>{const up=document.createElement('canvas');up.width=320;up.height=180;setRead(r);
     const blob=await new Promise(r=>up.toBlob(r));const dt=new DataTransfer();dt.items.add(new File([blob],'u.png',{type:'image/png'}));
     document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt}))}})()`;
{const p=await page();await p.evaluate(liveStub);
 const r=await p.evaluate(async()=>{
   setRead(mk(E,[1,3,6,7],0,[0,0]));await document.getElementById('scLive').onclick();await until(()=>st().h[0].join()==='1,3,6,7');const h1=st().h[0].join();
   document.getElementById('scStop').click();setRead(mk(E,[0,1,3,7],0,[0,0]));await document.getElementById('scLive').onclick();
   await until(()=>st().h[0].join()==='0,1,3,7');const h2=st().h[0].join();document.getElementById('scStop').click();return {h1,h2}});
 ok(r.h1==='1,3,6,7'&&r.h2==='0,1,3,7','restarting live after Stop shows the hand now on screen ('+r.h1+' then '+r.h2+')');await p.close()}
{const p=await page();await p.evaluate(liveStub);
 const r=await p.evaluate(async()=>{
   setRead(mk(E,[1,3,6,7],0,[0,0]));await document.getElementById('scLive').onclick();await until(()=>st().h[0].join()==='1,3,6,7');
   // an upload of another position (A filled, 2-0, House's turn), then live reads of the live position again
   await upload(mk([1,...E.slice(1)],[1,3,6,7],1,[2,0]));await until(()=>st().b[0]===1);const b1=st().b[0];
   setRead(mk(E,[1,3,6,7],0,[0,0]));await until(()=>st().b[0]===0);const b2=st().b[0];document.getElementById('scStop').click();return {b1,b2}});
 ok(r.b1===1&&r.b2===0,'an upload during live gives way to the next live reads (slot A '+r.b1+' then '+r.b2+')');await p.close()}
// a resized window: a remembered table position is not reused at another frame size
{const p=await page();const r=await p.evaluate(()=>{const table=n=>{const c=document.createElement('canvas');c.width=480*n;c.height=270*n;const x=c.getContext('2d');
     [...PORTAU_TEMPLATES.board.data].forEach((z,i)=>{const a=i%368,b=Math.floor(i/368);if(((a>>1)^(b>>1))&1){const v=parseInt(z,36)*7;x.fillStyle='rgb('+[v,v,v]+')';x.fillRect(n*(56+a),n*(108+b),n,n)}});
     x.fillStyle='white';x.fillRect(229*n,122*n,23*n,21*n);return c};
   const a=table(3),c=table(4),read=(cv,h)=>PortauScan.read(cv,PORTAU_TEMPLATES.glyphs,PORTAU_TEMPLATES.text,h);const r0=read(a);
   let tiny;try{tiny=PortauScan.locate({W:1,H:1,d:new Uint8Array(4)})}catch(e){tiny='threw '+e.message}
   let same;try{same=read(a,r0.pose).board[6]}catch(e){same='threw '+e.message}
   return {slots:[r0,read(c,r0.pose),read(c)].map(x=>x.board[6]),same,tiny}});
 ok(r.slots.join()==='1,1,1','window resized: slot 7 still read with the earlier table position offered ('+r.slots.join()+')');
 ok(r.same===1,'same window size: the remembered table position is reused and slot 7 read ('+r.same+')');
 ok(r.tiny===null,'a 1×1 picture: no table, no error ('+r.tiny+')');await p.close()}
// board slot corrected by tapping, then a hand card corrected: the board correction stays
if(process.env.SHOT){const p=await page();const src='data:image/'+(process.env.SHOT.endsWith('webp')?'webp':'png')+';base64,'+fs.readFileSync(process.env.SHOT).toString('base64');
 await p.evaluate(async src=>{const blob=await (await fetch(src)).blob();const dt=new DataTransfer();dt.items.add(new File([blob],'s.png',{type:blob.type}));
   document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt}))},src);await p.waitForTimeout(1500);
 const r=await p.evaluate(async()=>{const st=()=>JSON.parse(localStorage.portau_state_v1),seq=[];const chips=()=>[...document.querySelectorAll('#scCards .sccard')];
   const slot=chips().find(c=>/^Board /.test(c.querySelector('small').textContent)&&c.querySelector('span').textContent==='Card');if(!slot)return 'no board card in this picture';
   const i=['A','2','3','4','5','6','7','8','9','10','J','Q','K'].indexOf(slot.querySelector('small').textContent.slice(6));seq.push(st().b[i]);
   slot.click();document.querySelector('#scPick button[data-r="13"]').click();await new Promise(r=>setTimeout(r,300));seq.push(st().b[i]);
   const label=chips()[i]&&chips().find(c=>c.querySelector('small').textContent==='Board '+['A','2','3','4','5','6','7','8','9','10','J','Q','K'][i]).querySelector('span').textContent;
   const hand=chips().find(c=>c.querySelector('small').textContent==='You'&&c.querySelector('span').textContent!=='?');const rk=hand.querySelector('span').textContent;
   hand.click();[...document.querySelectorAll('#scPick button')].find(x=>x.textContent===(rk==='Joker'?'JKR':rk)).click();await new Promise(r=>setTimeout(r,300));seq.push(st().b[i]);
   return {seq,label}});
 ok(r.seq&&r.seq.join()==='1,2,2'&&r.label==='Joker','board card corrected to a Joker stays one after a hand card is corrected ('+JSON.stringify(r)+')');await p.close()}
res.forEach(x=>console.log(x));console.log('errors',errs);await b.close();process.exit(res.some(x=>x.startsWith('FAIL'))||errs.length?1:0)})();
