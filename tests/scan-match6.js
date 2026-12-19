// Replays the lost match of portau-log-20261212-1203 (match 6) and checks live-read fixes. Needs Playwright:
// node tests/scan-match6.js
const {chromium}=require('playwright');const path=require('path'),fs=require('fs');
(async()=>{const b=await chromium.launch();const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve(__dirname,'..','index.html'));await p.evaluate(()=>localStorage.clear());await p.reload();
const R='A 2 3 4 5 6 7 8 9 10 J Q K JKR'.split(' ');
const bd=s=>s.split(' ').map(x=>x==='.'?0:x==='JKR'?2:1),hd=s=>s.split(' ').map(x=>R.indexOf(x));
const apply=async(board,you,house,turn,sc,wait=2500)=>{await p.evaluate(r=>PortauApp.apply(r,{src:'test'}),{board:bd(board),hands:[hd(you),hd(house)],turn,scores:sc});await p.waitForTimeout(wait)};
const st=()=>p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('portau_state_v1'));return {fr:s.fr,disc:s.disc,turn:s.turn,
  verdict:document.getElementById('verdict').innerText.split('\n').slice(0,2).join(' | '),opts:[...document.querySelectorAll('#out tr')].slice(1).map(t=>t.innerText.replace(/\s+/g,' ').trim())}});
const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);const frTxt=a=>a.map(r=>R[r]).join(' ');
// entries 74-80 of match 6
await apply('A . 3 . . . 7 JKR 9 10 . Q .','2 3 J J','6 7 8 Q',0,[9,10],300);
await apply('A . 3 . . . 7 JKR 9 10 . Q .','A 2 3 J','6 7 8 Q',0,[8,10],300);
await apply('A . 3 . . . 7 JKR 9 10 . Q .','A 2 7 J','6 7 8 Q',0,[7,10],300);
let s=await st();ok(frTxt(s.fr[0])==='A 7','entry 76: A and 7 drawn this turn ('+frTxt(s.fr[0])+')');
// one read caught your play and the House's reply together: the turn passed and came back
await apply('A 2 3 . . 6 7 JKR 9 10 . Q .','A 6 7 J','7 8 Q JKR',0,[14,14],300);
s=await st();ok(!s.fr[0].length,'entry 77: new turn, no card marked ('+frTxt(s.fr[0])+')');
await apply('A 2 3 . . 6 7 JKR 9 10 . Q .','A 7 J K','7 8 Q JKR',0,[13,14],300);
s=await st();ok(frTxt(s.fr[0])==='K','entry 78: only the K is marked ('+frTxt(s.fr[0])+')');
await apply('A 2 3 JKR . 6 7 JKR 9 10 J Q .','A 7 10 K','7 8 9 Q',0,[20,18],300);
await apply('A 2 3 JKR . 6 7 JKR 9 10 J Q .','A 7 K K','7 8 9 Q',0,[19,18]);
s=await st();console.log('entry 80:',s.verdict);s.opts.slice(0,5).forEach(o=>console.log('    ',o));
ok(frTxt(s.fr[0])==='K','entry 80: only the K drawn this turn is marked ('+frTxt(s.fr[0])+')');
ok(s.opts.some(o=>/^Trade a dead card/.test(o)),'entry 80: trading the A or 7 is offered again');
// turn label lags after a play: the page passes the turn itself
const ft=await p.evaluate(()=>{const U=PortauScanUI,B=[1,1,1,2,0,1,1,2,1,1,1,1,0],out=[];
  U.setApplied({board:B,hands:[[0,6,12,12],[6,7,8,11]],turn:0,scores:[19,18]});
  const B2=B.slice();B2[12]=1;out.push(U.fixTurn({board:B2,hands:[[0,6,12],[6,7,8,11]],turn:0}).turn);   // played K, label still says you
  U.setApplied({board:B2,hands:[[0,6,12],[6,7,8,11]],turn:1,scores:[21,18]});
  out.push(U.fixTurn({board:B2,hands:[[0,6,12,9],[6,7,8,11]],turn:0}).turn);   // label still lagging: hold
  out.push(U.fixTurn({board:B2,hands:[[0,6,12,9],[6,7,8,11]],turn:1}).turn);   // label agrees
  out.push(U.fixTurn({board:B2,hands:[[0,6,12,9],[6,7,8,11]],turn:0}).turn);   // later a real end turn: label wins
  const B3=B2.slice();B3[4]=2;const B4=B3.slice();B4[7]=1;
  U.setApplied({board:B2,hands:[[0,6,12,9],[6,7,8,11]],turn:0,scores:[21,18]});U.fixTurn({board:B2,hands:[[0,6,12,9],[6,7,8,11]],turn:0});
  // 3 s after that end of turn (a turn change just before cards land can be the label switching early: tests/scan-turn.js)
  const now0=Date.now;Date.now=()=>now0()+3000;
  out.push(U.fixTurn({board:B4,hands:[[0,6,12],[6,8,11]],turn:0}).turn);   // two plays seen at once: back to the same side
  Date.now=now0;return out});
ok(JSON.stringify(ft)==='[1,1,1,0,0]','turn passes on a play even while the label lags; label wins once it agrees '+JSON.stringify(ft));
// the draw after a trade arrives in a later read with the same score: accepted, not held as a misread
const dr=await p.evaluate(()=>{const U=PortauScanUI;U.setApplied({board:[1,0,0,0,0,0,1,0,0,1,0,0,0],hands:[[1,8,11],[2,6,8,11]],turn:0,scores:[1,2]});
  return U.stabilise({board:[1,0,0,0,0,0,1,0,0,1,0,0,0],hands:[[1,8,11,12],[2,6,8,11]],turn:0,scores:{you:{value:1},house:{value:2}},
    boxes:[[1,8,11,12],[2,6,8,11]].flatMap((h,q)=>h.map((v,i)=>({kind:'hand',p:q,j:i,cl:{rank:v,d:0.1,margin:0.2}})))}).r.hands[0]});
ok(JSON.stringify(dr)==='[1,8,11,12]','a card that arrives with no score change (the draw) is accepted');
// House's turn: shown as a wait, not as advice
await apply('A 2 3 JKR . 6 7 JKR 9 10 J Q K','A 7 K K','4 8 9 J',1,[21,16]);
s=await st();console.log('House turn:',s.verdict);ok(/^House's turn: wait/.test(s.verdict)&&!/should/.test(s.verdict),"House's turn reads as a wait");
// an unknown card stays in the tray until identified (SHOT: a screenshot with a card the scanner cannot read; RANK: its rank)
const img=process.env.SHOT,rank=process.env.RANK||'Q';
if(img&&fs.existsSync(img)){const data='data:image/'+(img.endsWith('webp')?'webp':'png')+';base64,'+fs.readFileSync(img).toString('base64');
  await p.evaluate(async d=>{const im=new Image();im.src=d;await im.decode();const dt=new DataTransfer();
    const blob=await (await fetch(d)).blob();dt.items.add(new File([blob],'s.img',{type:blob.type}));
    document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))},data);await p.waitForTimeout(1500);
  const n1=await p.evaluate(()=>PortauScanUI.needCount());
  await p.evaluate(()=>{const b=document.querySelector('#scNeed .sccard');b&&b.click()});await p.waitForTimeout(200);
  await p.evaluate(rank=>{const b=[...document.querySelectorAll('#scPick button')].find(x=>x.textContent===rank);b&&b.click()},rank);await p.waitForTimeout(500);
  const n2=await p.evaluate(()=>PortauScanUI.needCount());
  if(!n1)console.log('skip: every card in SHOT reads, so the tray has nothing to keep');else ok(n2===n1-1,`unknown card kept in the tray (${n1}) until identified (${n2} left)`)}
console.log(res.join('\n'));console.log('errors',errs);await b.close()})();
