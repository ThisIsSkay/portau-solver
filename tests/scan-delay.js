// Refresh delay of live scan: plays screenshots of one match, in order, as a live picture and times how long the page
// takes to follow each change; also at the few pictures a second a game draws while another window is in front.
// Needs Playwright and screenshots (not in the repo): SHOTS=1.webp,2.webp,... node tests/scan-delay.js [root] [rate] [fps]
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
if(!process.env.SHOTS){console.log('set SHOTS to screenshots of one match, in order');process.exit(0)}
const root=path.resolve(process.argv[2]||path.join(__dirname,'..')),types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const srv=http.createServer((q,r)=>{const f=path.join(root,q.url.split('?')[0]);if(!f.startsWith(root)||!fs.existsSync(f))return r.writeHead(404).end();r.writeHead(200,{'content-type':types[path.extname(f)]});fs.createReadStream(f).pipe(r)});
const src=process.env.SHOTS.split(',').map(f=>'data:image/'+path.extname(f).slice(1)+';base64,'+fs.readFileSync(f).toString('base64'));
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://127.0.0.1:${srv.address().port}/index.html`,b=await chromium.launch();let bad=0;
 for(const rate of process.argv[3]?[process.argv[3]]:['100','50'])for(const fps of process.argv[4]?[+process.argv[4]]:[30,3]){const p=await b.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(url);await p.evaluate(()=>localStorage.clear());await p.reload();await p.click('#reset');await p.selectOption('#scRate',rate);
  const r=await p.evaluate(async([src,fps])=>{const I=[];for(const s of src){const i=new Image();i.src=s;await i.decode();I.push(i)}
    const c=document.createElement('canvas');c.width=I[0].width;c.height=I[0].height;const x=c.getContext('2d');let cur=0,n=0;
    // a faint flicker, like the game's moving lights, so that each picture is a new one
    const draw=()=>{x.drawImage(I[cur],0,0,c.width,c.height);x.fillStyle=`rgba(255,255,255,${(n++%4)*.005})`;x.fillRect(0,0,c.width,c.height)};draw();const tm=setInterval(draw,1000/fps);
    navigator.mediaDevices.getDisplayMedia=async()=>c.captureStream(fps);document.getElementById('scLive').click();
    const S=()=>{const s=JSON.parse(localStorage.portau_state_v1);return s.b.join('')+s.h.join('|')+s.sc},out=[],w=ms=>new Promise(r=>setTimeout(r,ms));
    let was=S();for(let i=0;i<I.length;i++){if(i){cur=i;draw()}const t=performance.now();while(S()===was&&performance.now()-t<8000)await w(10);if(i)out.push(Math.round(performance.now()-t));await w(1200);was=S()}
    clearInterval(tm);const s=JSON.parse(localStorage.portau_state_v1);return {out,disc:s.disc,sc:s.sc,h:s.h,b:s.b.join('')}},[src,fps]);
  if(errs.length)bad++;const a=r.out.slice().sort((x,y)=>x-y);
  console.log(`${1000/rate} scans/s, game drawing ${fps}/s: median ${a[a.length>>1]} ms, slowest ${a[a.length-1]} ms | ends ${r.b} ${r.sc} discards ${r.disc.join('')} ${errs.join()}`);await p.close()}
 await b.close();srv.close();process.exit(bad?1:0)})();
