// Match log and saved position: damaged storage, a hand edit still waiting to be logged when New game, Clear log or
// Download log is pressed, advice kept with the exact position it was for, storage full, the entry cap, captures in the
// score check, and pictures dropped from the log. Needs Playwright: node tests/log.js
const {chromium}=require('playwright');const path=require('path');
const url='file://'+path.resolve(__dirname,'..','index.html');
(async()=>{const b=await chromium.launch();const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);const errs=[];
const page=async init=>{const p=await b.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());if(init)await p.addInitScript(init);await p.goto(url);return p};
const E=Array(13).fill(0);
const apply=(p,r,meta)=>p.evaluate(([r,meta])=>PortauApp.apply(r,meta),[r,meta||{src:'test'}]);
const entries=p=>p.evaluate(()=>PortauLog.exportObj().entries);
const idle=p=>p.waitForFunction(()=>!document.getElementById('verdict').classList.contains('busy'),null,{timeout:15000});
const edit=async(p,id,v)=>{await p.fill('#'+id,v);await p.dispatchEvent('#'+id,'change')};
// each check on its own page; one that throws is a failure, and the rest still run
const t=async(name,fn)=>{try{await fn()}catch(e){ok(false,name+': threw '+String(e.message).split('\n')[0])}};
// damaged saved position: valid JSON with values the page cannot hold
await t('damaged saved position',async()=>{const p=await page();await p.evaluate(()=>{localStorage.portau_state_v1=JSON.stringify({b:Array(13).fill(0),h:[[0,1],[]],sc:[0,0],disc:[-1,...Array(13).fill(0)],turn:2,tc:'x',dn:-5})});
 const e0=errs.length;await p.reload();await p.waitForTimeout(1000);
 const r=await p.evaluate(()=>{const s=JSON.parse(localStorage.portau_state_v1);return {turn:s.turn,disc:s.disc[0],tc:s.tc,dn:s.dn,verdict:document.getElementById('verdict').innerText.split('\n')[0]}});
 ok(errs.length===e0&&r.turn===0&&r.disc===0&&r.tc===1&&r.dn===null&&r.verdict,'damaged saved position (a discard of −1, turn 2, …): the page opens and shows advice ('+JSON.stringify(r)+')');await p.close()});
// damaged match log: records that are not entries are left out
await t('damaged match log',async()=>{const p=await page();await p.evaluate(()=>{localStorage.portau_log_v1='[null,{"n":"x"},5]'});const e0=errs.length;await p.reload();
 await apply(p,{board:E,hands:[[0,1,2,3],[4,5,6,7]],turn:0,scores:[0,0]});await p.waitForTimeout(500);
 const r=await p.evaluate(()=>({n:PortauLog.entries().length,you:document.getElementById('s0').value,sum:document.getElementById('lgSum').textContent}));
 ok(errs.length===e0&&r.n===1&&r.you==='0','damaged match log: left out, and the next position is shown and logged ('+JSON.stringify(r)+')');await p.close()});
// a score typed just before New game: logged in the match it belongs to
await t('score typed before New game',async()=>{const p=await page();await apply(p,{board:E,hands:[[0,1,2,3],[4,5,6,7]],turn:0,scores:[9,7]});await p.waitForTimeout(300);
 await edit(p,'s0','8');await p.click('#reset');await p.waitForTimeout(3500);   // a hand edit is logged 1.5 s after the last change
 const e=await entries(p),i8=e.findIndex(x=>x.score==='8-7'),ng=e.findIndex(x=>x.src==='new-game');
 ok(i8>=0&&i8<ng&&e[i8].match===e[0].match&&e[ng].match===e[0].match+1&&!e.slice(ng+1).some(x=>x.score==='8-7'),
   'a score typed just before New game is logged in the old match ('+e.map(x=>x.match+' '+x.src+' '+x.score).join(', ')+')');await p.close()});
// … just before Clear log: the log stays empty
await t('score typed before Clear log',async()=>{const p=await page();await apply(p,{board:E,hands:[[0,1,2,3],[4,5,6,7]],turn:0,scores:[9,7]});await p.waitForTimeout(300);
 await edit(p,'s0','8');await p.click('#lgClr');await p.waitForTimeout(3500);
 const n=await p.evaluate(()=>PortauLog.entries().length);ok(n===0,'Clear log right after typing a score leaves the log empty ('+n+' entries)');await p.close()});
// … just before Download log: the file has it
await t('score typed before Download log',async()=>{const p=await page();await apply(p,{board:E,hands:[[0,1,2,3],[4,5,6,7]],turn:0,scores:[9,7]});await p.waitForTimeout(300);
 await edit(p,'s0','8');const e=await entries(p);
 ok(e.length===2&&e[1].score==='8-7','Download log right after typing a score includes it ('+e.map(x=>x.score).join(', ')+')');await p.close()});
// advice stays with the position it was worked out for: a discard and the deck count are part of the position
await t('advice kept with its position',async()=>{const p=await page();const bd=Array(13).fill(1);bd[5]=0;await apply(p,{board:bd,hands:[[0,1,2,3],[4,5,6,7]],turn:0,scores:[5,5]});await idle(p);await p.waitForTimeout(300);
 const before=(await entries(p)).slice(-1)[0].advice;
 await p.evaluate(()=>document.querySelector('#pd [data-adddc="0"]').click());await edit(p,'dn','0');await idle(p);await p.waitForTimeout(2000);
 const e=await entries(p),a=e[e.length-2],z=e[e.length-1];
 ok(e.length===2&&JSON.stringify(a.advice)===JSON.stringify(before)&&!a.discards&&z.discards==='A'&&z.settings&&z.settings.dn===0&&z.advice,
   'a discard and a deck count of 0 entered after the advice: a new entry with its own advice, the first keeps "'+(before&&before.options[0].opt)+'" (now "'+(z.advice&&z.advice.options[0].opt)+'")');await p.close()});
// storage full: the log in memory (and so Download log) keeps everything
await t('storage full',async()=>{const p=await page(()=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='portau_log_v1'&&window.__full)throw new DOMException('full','QuotaExceededError');return real.call(this,k,v)}});
 const n=await p.evaluate(async()=>{window.__full=true;for(let i=0;i<5;i++)PortauLog.newMatch();await new Promise(r=>setTimeout(r,700));return PortauLog.entries().length});
 ok(n===5,'storage full: the log in memory keeps all 5 entries ('+n+')');await p.close()});
// the entry cap holds for New game entries too
await t('entry cap',async()=>{const p=await page();const n=await p.evaluate(()=>{for(let i=0;i<1501;i++)PortauLog.newMatch();return PortauLog.entries().length});
 ok(n===1500,'1501 New game entries: the newest 1500 are kept ('+n+')');await p.close()});
// a capture with both scores read: points that do not match the rules are flagged
await t('capture score check',async()=>{const p=await page();const j=E.slice();j[0]=2;const a=E.slice();a[0]=1;
 await apply(p,{board:j,hands:[[0,1,2,3],[4,5,6,7]],turn:0,scores:[0,0]},{src:'scan-live',scoreRead:[true,true]});
 await apply(p,{board:a,hands:[[1,2,3,13],[4,5,6,7]],turn:1,scores:[7,0]},{src:'scan-live',scoreRead:[true,true]});
 const z=(await entries(p)).slice(-1)[0];
 ok(z.needs_review&&z.problems.some(x=>/scored \+7/.test(x)),'your A takes the Joker on A and your score shows +7: flagged for review ('+JSON.stringify(z.problems||[])+')');await p.close()});
// pictures: once the oldest is dropped (30 kept), no entry or button points at it
await t('pictures',async()=>{const p=await page();const r=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=36;
   for(let i=0;i<31;i++)PortauApp.apply({board:Array(13).fill(0),hands:[[0,1,2],[4,5,6,7]],turn:0,scores:[i,0]},{src:'scan-live',canvas:c,
     cards:[[{r:0,conf:'sure'},{r:1,conf:'sure'},{r:2,conf:'sure'},{r:null,conf:'unknown'}],[4,5,6,7].map(r=>({r,conf:'sure'}))]});
   const x=PortauLog.exportObj(),refs=x.entries.filter(e=>e.pic).map(e=>e.pic),btn=[...document.querySelectorAll('[data-lgpic]')].map(b=>b.dataset.lgpic);
   return {pics:Object.keys(x.pictures).length,refs:refs.length,missing:refs.concat(btn).filter(id=>!x.pictures[id]).length}});
 ok(r.pics===30&&r.refs===30&&r.missing===0,'31 flagged scans: 30 pictures kept, and every picture reference and button has its picture ('+JSON.stringify(r)+')');await p.close()});
res.forEach(x=>console.log(x));console.log('errors',errs);await b.close();process.exit(res.some(x=>x.startsWith('FAIL'))||errs.length?1:0)})();
