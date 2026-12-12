// Needs Playwright and a screenshot of the table (not in the repo): SHOT=path/to/table.png node tests/scan-vote-live.js
// Live: one card blotted out (or swapped for another card's corner) in every 4th frame. The page should keep the true
// hand, never apply a wrong one, and leave the "Needs your help" tray empty.
const {chromium}=require('playwright');const fs=require('fs');
if(!process.env.SHOT){console.log('set SHOT to a screenshot of the table');process.exit(0)}
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:900}});const errs=[];
p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+require('path').resolve(__dirname,'..','index.html'));
await p.evaluate(()=>localStorage.setItem('portau_state_v1',JSON.stringify({b:Array(13).fill(0),h:[[],[]],sc:[0,0],turn:1})));await p.reload();
const src='data:image/png;base64,'+fs.readFileSync(process.env.SHOT).toString('base64');
for(const mode of ['blot','swap']){
await p.goto('file://'+require('path').resolve(__dirname,'..','index.html'));
const out=await p.evaluate(async([src,mode])=>{const img=new Image();img.src=src;await img.decode();
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);
  const r=PortauScan.read(c,PORTAU_TEMPLATES.glyphs,PORTAU_TEMPLATES.text);const hb=r.boxes.filter(b=>b.kind==='hand'&&b.p===0&&!b.empty&&b.box);
  const g=hb[0].box,g2=hb[1].box;let n=0,bad=0;
  window.__iv&&clearInterval(window.__iv);
  window.__iv=setInterval(()=>{x.drawImage(img,0,0);if(++n%4===0){bad++;if(mode==='blot'){x.fillStyle='#222';x.fillRect(g.x-3,g.y-3,g.w+6,g.h+6)}
      else x.drawImage(img,g2.x-2,g2.y-2,g2.w+4,g2.h+4,g.x-2,g.y-2,g.w+4,g.h+4)}},70);
  // how a bad frame reads on its own
  x.drawImage(img,0,0);if(mode==='blot'){x.fillStyle='#222';x.fillRect(g.x-3,g.y-3,g.w+6,g.h+6)}else x.drawImage(img,g2.x-2,g2.y-2,g2.w+4,g2.h+4,g.x-2,g.y-2,g.w+4,g.h+4);
  const badRead=PortauScan.read(c,PORTAU_TEMPLATES.glyphs,PORTAU_TEMPLATES.text).hands[0];x.drawImage(img,0,0);
  window.__applied=[];const orig=PortauApp.apply;{PortauApp.apply=(r,m)=>{window.__applied.push(JSON.stringify(r.hands[0].slice().sort((a,b)=>a-b)));return orig(r,m)}}
  navigator.mediaDevices.getDisplayMedia=async()=>c.captureStream(15);
  return {truth:r.hands[0],badRead}},[src,mode]);
await p.click('#scLive');await p.waitForTimeout(6000);
const res=await p.evaluate(()=>({applied:[...new Set(window.__applied)],need:PortauScanUI.needCount(),msg:document.getElementById('scMsg').textContent,st:JSON.parse(localStorage.getItem('portau_state_v1')).h[0]}));
await p.click('#scStop');
const want=JSON.stringify(out.truth.slice().sort((a,b)=>a-b));
console.log(`${mode}: true hand ${JSON.stringify(out.truth)}, a bad frame alone reads ${JSON.stringify(out.badRead)}`);
console.log(`  hands applied over 6 s: ${res.applied.join(' | ')}; tray: ${res.need}; shown: ${JSON.stringify(res.st)}`);
console.log((res.applied.length===1&&res.applied[0]===want&&res.need===0?'ok   ':'FAIL ')+mode+': only the true hand was applied, tray empty');}
console.log('errors',errs);await b.close()})();
