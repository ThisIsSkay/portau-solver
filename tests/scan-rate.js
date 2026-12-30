// Scan speed: the live scan reads about as often as chosen, and never reads the same video frame twice in a row.
// Served over http like the live site, so the look-ahead runs in its worker. Needs Playwright and a screenshot of the
// table (not in the repo): SHOT=table.png node tests/scan-rate.js
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
if(!process.env.SHOT){console.log('set SHOT to a screenshot of the table');process.exit(0)}
const root=path.resolve(__dirname,'..'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const srv=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html'));
  if(!f.startsWith(root)||!fs.existsSync(f))return r.writeHead(404).end();r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
const src='data:image/png;base64,'+fs.readFileSync(process.env.SHOT).toString('base64');
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://127.0.0.1:${srv.address().port}/index.html`;
const b=await chromium.launch();const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);const errs=[];
async function run(rate,fps){const p=await b.newPage({viewport:{width:1280,height:900}});p.on('pageerror',e=>errs.push(e.message));
  await p.goto(url);await p.evaluate(()=>localStorage.clear());await p.reload();await p.selectOption('#scRate',String(rate));
  await p.evaluate(async([src,fps])=>{const img=new Image();img.src=src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const x=c.getContext('2d');let n=0;const draw=()=>{x.drawImage(img,0,0);x.fillStyle=`rgba(255,255,255,${(n++%4)*0.005})`;x.fillRect(0,0,c.width,c.height)};draw();
    setInterval(draw,1000/fps);navigator.mediaDevices.getDisplayMedia=async()=>c.captureStream(fps)},[src,fps]);
  await p.click('#scLive');await p.waitForTimeout(5000);
  const o=await p.evaluate(()=>({hz:parseFloat(document.getElementById('scHz').textContent.replace(/[^0-9.]/g,'')),h:JSON.parse(localStorage.getItem('portau_state_v1')).h[0],kept:localStorage.getItem('portau_scanrate2')}));
  await p.click('#scStop');await p.close();return o}
for(const [rate,want] of [[500,2],[200,5],[100,10],[50,20]]){const o=await run(rate,30);
  ok(o.hz>=want*0.7&&o.hz<=want*1.15&&o.h.length===4&&o.kept===String(rate),`${want} scans/s chosen: ${o.hz}/s made, hand read ${JSON.stringify(o.h)}`)}
const o=await run(50,5);ok(o.hz<=6.5&&o.h.length===4,`20 scans/s chosen, game picture only 5 frames/s: ${o.hz}/s made (each frame read once)`);
res.forEach(x=>console.log(x));console.log('errors',errs);await b.close();srv.close();process.exit(res.some(x=>x.startsWith('FAIL'))||errs.length?1:0)})();
