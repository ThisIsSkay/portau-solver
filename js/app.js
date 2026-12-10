{
const R=['A','2','3','4','5','6','7','8','9','10','J','Q','K','Joker'];
const KEY='portau_state_v1';
const DEF={b:[0,0,1,0,0,0,1,0,0,2,0,1,0],h:[[0,4,8,13],[1,5,9,12]],sc:[9,7],turn:0,tl:4,tc:1,dp:4,hm:'best',cap:0,dn:null,ps:0,tt:0};
const okHand=a=>Array.isArray(a)&&a.length<=4&&a.every(r=>Number.isInteger(r)&&r>=0&&r<14);
const valid=x=>x&&Array.isArray(x.b)&&x.b.length===13&&x.b.every(v=>v===0||v===1||v===2)&&Array.isArray(x.h)&&x.h.length===2&&x.h.every(okHand)&&Array.isArray(x.sc)&&x.sc.length===2;
let S=null,hist=[],lastRes=[],lastStuck=[],token=0;
try{const x=JSON.parse(localStorage.getItem(KEY));if(valid(x))S={...DEF,...x}}catch(e){}
if(!S)S=JSON.parse(JSON.stringify(DEF));
const $=id=>document.getElementById(id);
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
const push=()=>{hist.push(JSON.stringify(S));if(hist.length>80)hist.shift()};
const counts=list=>{const c=Array(14).fill(0);for(const r of list)c[r]++;return c};
const sum=a=>a.reduce((x,y)=>x+y,0);
const sg=x=>{const r=Math.round(x*10)/10;return (r>0?'+':r<0?'−':'±')+Math.abs(r).toFixed(1)};
const cls=x=>x>=0.05?'pos':x<=-0.05?'neg':'';
const mvText=m=>m.cap?`${R[m.c]} onto the Joker at ${R[m.s]}`:m.c===13?`Joker at ${R[m.s]}`:`${R[m.c]} at ${R[m.s]}`;
const over=()=>S.b.every(x=>x)||S.ps>=2;
function baseState(view){// engine's player 0 is always the side to move
  const h0=counts(S.h[0]),h1=counts(S.h[1]);
  let st={b:S.b.slice(),h:[h0,h1],sc:S.sc.slice(),pd:[0,0],dk:deckFrom(S.b,h0,h1),dn:S.dn==null?Infinity:S.dn,passes:S.ps>=1?1:0};
  if(view===1)st={...st,h:[h1,h0],sc:[S.sc[1],S.sc[0]]};
  if(sum(st.h[1])<4&&st.dn>0&&sum(st.dk)>0)st.pd[1]=1;   // opponent's new card not entered yet: average it
  return st}
function timed(fn,steps){let out=null,used=0;const t0=Date.now();
  for(const k of steps){PE.deadline=out?t0+900:Infinity;PE.nodes=0;
    try{out=fn(k);used=k}catch(e){if(e!=='budget')throw e;break}}
  PE.deadline=Infinity;return {out,used}}
function drawRail(best){
  $('rail').innerHTML=S.b.map((x,i)=>{const p=x?0:slotPts(S.b,i),isB=best&&best.s===i,tag=x===1?'card':x===2?'Joker':'';
    return `<button class="slot ${x===1?'c':x===2?'j':'p'+p}${isB?' best':''}" data-slot="${i}" aria-label="${R[i]} slot: ${x?tag:'empty, scores '+p}"><span class="r">${R[i]}</span>${x?`<span class="tag">${tag}</span>`:`<span class="p">+${p}</span>`}</button>`}).join('')}
function render(){save();
  const me=S.turn===0;
  $('tMe').setAttribute('aria-pressed',me);$('tHouse').setAttribute('aria-pressed',!me);
  $('s0').value=S.sc[0];$('s1').value=S.sc[1];$('tl').value=S.tl;$('tc').value=S.tc;$('dp').value=S.dp;$('hm').value=S.hm;$('cp').value=S.cap;$('dn').value=S.dn==null?'':S.dn;
  const seen=counts([...S.h[0],...S.h[1]]);S.b.forEach((x,i)=>{if(x===1)seen[i]++;if(x===2)seen[13]++});
  for(const p of [0,1]){const hand=S.h[p];
    $('h'+p).innerHTML=hand.map((r,i)=>`<button class="chip${r===13?' jk':''}${r<13&&S.b[r]===1?' dead':''}" data-p="${p}" data-i="${i}" aria-label="Remove ${R[r]}">${r===13?'JKR':R[r]}</button>`).join('')+
      Array(Math.max(0,4-hand.length)).fill('<span class="chip ghost">add</span>').join('');
    $('p'+p).innerHTML=R.map((r,i)=>`<button data-add="${p}" data-r="${i}" ${hand.length>=4||seen[i]>=4?'disabled':''}>${i===13?'JKR':r}</button>`).join('')}
  drawRail(null);
  $('verdict').innerHTML='<div class="why">Working it out…</div>';
  const my=++token;setTimeout(()=>{if(my===token)analyse()},0)}
function analyse(){
  const me=S.turn===0,who=me?'You':'The House',view=S.turn;
  if(over()){$('verdict').innerHTML=`<div class="big">Game over. ${S.sc[0]>S.sc[1]?'You win':S.sc[0]<S.sc[1]?'House wins':'Draw'} ${S.sc[0]}–${S.sc[1]}</div><div class="why">${S.ps>=2?'Both sides ended their turn in a row.':'All 13 slots are filled.'}</div>`;
    $('out').innerHTML='<p class="note">Press New game to start again.</p>';$('mvTitle').textContent='Game over';return}
  const st=baseState(view),opt={jb:3,cap:S.cap,greedy:view===0&&S.hm==='greedy'};
  const hs=sum(st.h[0]);
  const deckLeft=st.dn>0&&sum(st.dk)>0,os=sum(st.h[1]);
  const warn=(hs<4&&deckLeft?`<div class="warn">${me?'Your':"The House's"} hand shows ${hs} card${hs===1?'':'s'}. Add the card just drawn for an exact answer.</div>`:'')+
    (os<4&&deckLeft?`<div class="warn">${me?"The House's":'Your'} hand shows ${os} card${os===1?'':'s'}. Add its new card too; until then the solver averages over what it might be.</div>`:'');
  const ms=movesFor(st.b,st.h[0],S.cap);
  if(ms.length){
    const {out:res0,used}=timed(d=>rootMoves(st,d,opt),[2,4,6].filter(d=>d<=S.dp));
    const diff=st.sc[0]-st.sc[1];
    const res=res0.map(r=>({...r,edge:r.v-diff,hn:movesFor(apply(st,0,r.m).b,st.h[1],S.cap)[0]||null}));
    if(!me&&S.hm==='greedy')res.sort((a,b)=>b.m.pts-a.m.pts||b.edge-a.edge);
    else res.sort((a,b)=>Math.round(b.edge*10)-Math.round(a.edge*10)||b.m.pts-a.m.pts);
    lastRes=res;const r=res[0];
    $('mvTitle').textContent=(me?'Your':"The House's")+' legal plays, best first';
    const nowTxt=m=>m.cap?`${S.cap?'+'+S.cap:'0'}, takes Joker`:'+'+m.pts;
    $('out').innerHTML=warn+`<div class="scroll"><table><thead><tr><th>Play</th><th class="n">Now</th><th>${me?'House next':'You next'}</th><th class="n">${me?'Edge':'House edge'}</th><th></th></tr></thead><tbody>`+
      res.map((x,i)=>`<tr class="${i?'':'top1'}"><td>${mvText(x.m)}</td><td class="n">${nowTxt(x.m)}</td><td>${x.hn?'+'+x.hn.pts+' at '+R[x.hn.s]:'nothing'}</td><td class="n ${cls(x.edge)}">${sg(x.edge)}</td><td><button data-play="${i}">Played</button></td></tr>`).join('')+
      `</tbody></table></div><p class="note">Look-ahead used: ${used} plays${used<S.dp?' (cut short to stay quick; it deepens as the board fills)':''}.${me?'':S.hm==='greedy'?' Sorted by points now, since you assume a greedy House.':' Assumes you answer well.'}</p>`;
    $('verdict').innerHTML=`<div class="big">${who} should play <b>${mvText(r.m)}</b></div><div class="why">${r.m.cap?'Takes the Joker'+(S.cap?' for +'+S.cap:''):'+'+r.m.pts+' now'}${r.hn?`, then ${me?'the House':'you'} can score +${r.hn.pts}`:''}. ${me?'Edge':'House edge'} over ${used} plays: ${sg(r.edge)}.</div>`;
    drawRail(r.m);return}
  // no legal play
  lastRes=[];
  const canTrade=!S.tt&&(me?S.tl>0:true);
  const {out:o,used}=timed(k=>stuckOptions(st,k,opt,S.tc,canTrade),[1,3,5].filter(k=>k<S.dp));
  const opts=[];
  opts.push({id:'end',label:'End turn',v:o.end,why:o.endsGame?'Ends the game now, since the other side just ended its turn.':S.tt?'A traded card that can’t be played ends the turn.':'No cost. If the other side also ends its turn, the game ends.'});
  if(o.trade!==undefined)opts.push({id:'trade',label:`Trade 1 card (−${S.tc})`,v:o.trade,why:`${Math.round(o.tradeP*100)}% chance the new card can be played straight away.`});
  if(o.redraw!==undefined&&!S.tt)opts.push({id:'redraw',label:'Redraw whole hand',v:o.redraw,why:`Ends the turn. ${Math.round(o.redrawP*100)}% chance the new hand has a play.`});
  opts.sort((a,b)=>b.v-a.v);lastStuck=opts;
  $('mvTitle').textContent=me?'No legal play: your options':'House has no legal play';
  $('out').innerHTML=warn+`<div class="scroll"><table><thead><tr><th>Option</th><th>What happens</th><th class="n">${me?'Edge':'House edge'}</th><th></th></tr></thead><tbody>`+
    opts.map((x,i)=>`<tr class="${i?'':'top1'}"><td>${x.label}</td><td>${x.why}</td><td class="n ${cls(x.v)}">${sg(x.v)}</td><td><button data-opt="${x.id}">${me?'Did this':'House did this'}</button></td></tr>`).join('')+
    `</tbody></table></div><p class="note">Every card in ${me?'your':'the House’s'} hand is dead (its slot already holds a card), so which one is traded makes no difference. Compared over ${used} play${used>1?'s':''} after this turn.${me?'':' House trades are not counted against a limit.'}</p>`;
  $('verdict').innerHTML=`<div class="big">${me?'No play. Best option':'House has no play. Its best option'}: <b>${opts[0].label}</b></div><div class="why">${opts[0].why}</div>`}
function playMove(m){const p=S.turn,k=S.h[p].indexOf(m.c);if(k<0)return;push();
  S.h[p].splice(k,1);
  if(m.cap){S.h[p].push(13);S.b[m.s]=1;S.sc[p]+=S.cap}
  else{S.b[m.s]=m.c===13?2:1;S.sc[p]+=m.pts;if(S.dn!=null&&S.dn>0)S.dn--}
  S.h[p].sort((a,b)=>a-b);S.ps=0;S.tt=0;S.turn=1-p;render()}
function doOption(id){const p=S.turn;push();
  if(id==='end'){S.ps++;S.tt=0;S.turn=1-p}
  else if(id==='trade'){S.sc[p]-=S.tc;if(p===0)S.tl=Math.max(0,S.tl-1);S.h[p].shift();S.tt=1;if(S.dn!=null&&S.dn>0)S.dn--}
  else if(id==='redraw'){S.h[p]=[];if(S.dn!=null)S.dn=Math.max(0,S.dn-4);S.ps=0;S.tt=0;S.turn=1-p}
  render()}
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t||t.disabled)return;const d=t.dataset;
  if(d.slot!==undefined){push();S.b[+d.slot]=(S.b[+d.slot]+1)%3;render()}
  else if(d.add!==undefined){const p=+d.add;if(S.h[p].length<4){push();S.h[p].push(+d.r);S.h[p].sort((a,b)=>a-b);render()}}
  else if(d.i!==undefined){push();S.h[+d.p].splice(+d.i,1);render()}
  else if(d.play!==undefined){const r=lastRes[+d.play];if(r)playMove(r.m)}
  else if(d.opt!==undefined)doOption(d.opt)});
$('tMe').onclick=()=>{if(S.turn!==0){S.turn=0;S.tt=0;render()}};
$('tHouse').onclick=()=>{if(S.turn!==1){S.turn=1;S.tt=0;render()}};
$('undo').onclick=()=>{if(hist.length){S=JSON.parse(hist.pop());render()}};
$('reset').onclick=()=>{push();S={...DEF,b:Array(13).fill(0),h:[[],[]],sc:[0,0],tc:S.tc,dp:S.dp,hm:S.hm,cap:S.cap};render()};
const num=(v,lo)=>{const n=parseInt(v,10);return Number.isFinite(n)?Math.max(lo,n):lo};
$('s0').onchange=e=>{push();S.sc[0]=num(e.target.value,-99);render()};
$('s1').onchange=e=>{push();S.sc[1]=num(e.target.value,-99);render()};
$('tl').onchange=e=>{S.tl=num(e.target.value,0);render()};
$('dn').onchange=e=>{S.dn=e.target.value===''?null:num(e.target.value,0);render()};
$('tc').onchange=e=>{S.tc=+e.target.value;render()};
$('cp').onchange=e=>{S.cap=+e.target.value;render()};
$('dp').onchange=e=>{S.dp=+e.target.value;render()};
$('hm').onchange=e=>{S.hm=e.target.value;render()};
// Hook for the screen reader (js/scanui.js): replace board, hands and turn with what was read.
window.PortauApp={apply(r){push();S.b=r.board.slice();S.h=[r.hands[0].slice().sort((a,b)=>a-b),r.hands[1].slice().sort((a,b)=>a-b)];
  if(r.turn===0||r.turn===1)S.turn=r.turn;S.tt=0;render()}};
render();
}
