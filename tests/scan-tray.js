// The "Needs your help" tray takes cards that stay unreadable, not animation noise. Needs Playwright and screenshots of
// the table (not in the repo): SHOT=table.png SHOT2=table-with-an-unread-card.png node tests/scan-tray.js
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
if(!process.env.SHOT){console.log('set SHOT (and SHOT2) to screenshots of the table');process.exit(0)}
const url='file://'+path.resolve(__dirname,'..','index.html');
const data=f=>'data:image/'+(f.endsWith('webp')?'webp':'png')+';base64,'+fs.readFileSync(f).toString('base64');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:1000}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);
const fresh=async()=>{await p.goto(url);await p.evaluate(()=>localStorage.clear());await p.reload()};
if(process.env.SHOT2){await fresh();
  await p.evaluate(async src=>{const img=new Image();img.src=src;await img.decode();const dt=new DataTransfer();
    const blob=await (await fetch(src)).blob();dt.items.add(new File([blob],'s.png',{type:blob.type}));document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt}))},data(process.env.SHOT2));
  await p.waitForTimeout(1500);const n=await p.evaluate(()=>PortauScanUI.needCount());ok(n>=1,'upload: the unread card is in the tray ('+n+')');
  const box=await p.$('#scNeed');if(box&&process.env.TRAYPNG)await box.screenshot({path:process.env.TRAYPNG})}
// live: mode 'noise' puts a different patch of card art on your first card's corner every frame; 'fixed' puts the
// same unknown mark there every frame
for(const mode of ['noise','fixed']){await fresh();
  await p.evaluate(async([src,mode])=>{const img=new Image();img.src=src;await img.decode();
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);
    const r=PortauScan.read(c,PORTAU_TEMPLATES.glyphs,PORTAU_TEMPLATES.text);const hb=r.boxes.filter(b=>b.kind==='hand'&&b.p===0&&!b.empty&&b.box);
    const g=hb[0].box,art=hb[hb.length-1];let n=0;
    setInterval(()=>{x.drawImage(img,0,0);n++;x.fillStyle='#f4f4f2';x.fillRect(g.x-3,g.y-3,g.w+6,g.h*1.9);
      // a card sliding in: the art patch lands a few pixels elsewhere each frame
      if(mode==='noise'){const sx=art.cx-art.w*0.3+((n*37)%50)/50*art.w*0.5,sy=art.cy-art.h*0.3+((n*53)%50)/50*art.h*0.5,ox=((n*7)%13)-6,oy=((n*5)%11)-5;
        x.drawImage(img,sx,sy,g.w*1.2,g.h*1.2,g.x+ox,g.y+oy,g.w,g.h)}
      else{x.fillStyle='#2050c0';x.font=`bold ${Math.round(g.h*1.4)}px sans-serif`;x.fillText('&',g.x-1,g.y+g.h)}},70);
    navigator.mediaDevices.getDisplayMedia=async()=>c.captureStream(15)},[data(process.env.SHOT),mode]);
  await p.click('#scLive');await p.waitForTimeout(6000);
  const o=await p.evaluate(()=>({need:PortauScanUI.needCount(),cu:PortauLog.exportObj().closeups,h:JSON.parse(localStorage.getItem('portau_state_v1')).h[0]}));await p.click('#scStop');
  if(mode==='noise')ok(o.need===0,'live, a different art patch every frame: tray stays empty ('+o.need+'), hand shown '+JSON.stringify(o.h));
  else{ok(o.need===1,'live, the same unreadable mark every frame: one card in the tray ('+o.need+')');
    ok(o.cu.length>=1&&/^data:image\/jpeg/.test(o.cu[0].img)&&o.cu[0].v.length===320&&o.cu[0].who==='You','the log keeps a close-up of it ('+o.cu.length+', '+(o.cu[0]&&o.cu[0].why)+')')}}
res.forEach(x=>console.log(x));console.log('errors',errs);await b.close();process.exit(res.some(x=>x.startsWith('FAIL'))||errs.length?1:0)})();
