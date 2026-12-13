// The look-ahead runs in a worker when the page is served over http(s): the page's thread stays free while it thinks,
// and the advice matches the on-page search (page opened as a file). Needs Playwright: node tests/worker.js
const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const srv=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/,'/index.html'));
  if(!f.startsWith(root)||!fs.existsSync(f))return r.writeHead(404).end();r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
const R='A 2 3 4 5 6 7 8 9 10 J Q K JKR'.split(' ');const bd=s=>s.split(' ').map(x=>x==='.'?0:x==='JKR'?2:1),hd=s=>s.split(' ').map(x=>R.indexOf(x));
const spots=[['. . . . . . . . . . . . .','A 6 K K','2 6 K K'],['A . 3 . . . 7 JKR 9 10 . Q .','A 2 7 J','6 7 8 Q'],['A . . . 5 . . JKR . 10 . Q .','3 6 9 J','2 4 8 K']];
(async()=>{await new Promise(r=>srv.listen(0,r));const url=`http://127.0.0.1:${srv.address().port}/index.html`;
const b=await chromium.launch();const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);const errs=[];
async function run(u){const p=await b.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(u);await p.evaluate(()=>localStorage.clear());await p.reload();
  const out=[];for(const [board,you,house] of spots){
    out.push(await p.evaluate(async([b,h0,h1])=>{const gaps=[];let last=performance.now();const iv=setInterval(()=>{const t=performance.now();gaps.push(t-last);last=t},5);
      PortauApp.apply({board:b,hands:[h0,h1],turn:0,scores:[10,10]},{src:'test'});
      await new Promise(r=>{const t0=performance.now();const w=()=>!document.getElementById('verdict').classList.contains('busy')||performance.now()-t0>8000?r():setTimeout(w,50);setTimeout(w,100)});
      clearInterval(iv);return {gap:Math.round(Math.max(...gaps)),verdict:document.getElementById('verdict').innerText.split('\n')[0]}},[bd(board),hd(you),hd(house)]))}
  await p.close();return out}
const web=await run(url),file=await run('file://'+path.join(root,'index.html'));
spots.forEach((s,i)=>{ok(web[i].gap<120,`served page stays free while it thinks (longest wait ${web[i].gap} ms; as a file ${file[i].gap} ms)`);
  ok(web[i].verdict===file[i].verdict,`same advice from the worker: ${web[i].verdict}`+(web[i].verdict===file[i].verdict?'':` vs ${file[i].verdict}`))});
res.forEach(x=>console.log(x));console.log('errors',errs);await b.close();srv.close();process.exit(res.some(x=>x.startsWith('FAIL'))||errs.length?1:0)})();
