// Portau engine. Board b: 13 slots, 0 empty, 1 rank card, 2 Joker. Hands h[p]: counts[14], index 13 = Joker.
// State st: {b,h:[h0,h1],sc:[s0,s1],pd:[draws owed 0,1],dk:counts[14] of cards that can still be drawn,
//   dn:cards left in deck (Infinity = unknown),passes,
//   el:counts[14] of player 0's cards that may still be traded this turn (optional: default = whole hand),
//   tl:[single trades left this match for 0,1] (Infinity = no match limit)}
// Player 0 is always the side to move at the root. Values are from player 0's side:
//   opt.obj 'win'    -> chance of winning (a tie counts opt.tie, 0.5 = half a win), 0..1
//   opt.obj 'points' -> score lead plus opt.jb per Joker held.
// Rules (opt): tc single-trade cost; a single trade needs score >= max(1,tc) (confirmed: none at 0 points, no negative
// scores); cards drawn this turn can't be traded (confirmed) but can be played (confirmed); trading is allowed with a
// playable hand (confirmed). Unverified, configurable: allCost (Trade All & End Turn), recycle (discards go back into
// the deck), match trade limit (tl), cap (points for a card onto a Joker), deck make-up (deckFrom).
// A self-contained factory also lets file:// pages run this same search in a Blob worker.
function createPortauEngine(){
const J=13;
const PE={nodes:0,deadline:Infinity};
// Leaf calibration for the 'win' objective: final lead minus the leaf's lead estimate, from the side to move,
// by empty slots left (index 0..13). Mean and spread, measured by tests/calibrate.js over simulated games.
const CAL={mu:[0, 2.23, 1.43, 2.07, 1.94, 2.15, 2.09, 2.23, 2.11, 2.14, 2.03, 1.5, 0.06, 0.06],
           sd:[1, 5.14, 5.38, 6.46, 6.91, 7.44, 7.92, 8.36, 8.76, 9.13, 9.46, 9.72, 9.83, 9.83]};
function slotPts(b,i){let L=-1,R=-1;for(let k=i-1;k>=0;k--)if(b[k]){L=k;break}for(let k=i+1;k<13;k++)if(b[k]){R=k;break}
  if(L<0||R<0)return 2;return (i-L)===(R-i)?7:4}
function movesFor(b,h,cap){const m=[];
  for(let r=0;r<13;r++){if(!h[r])continue;if(b[r]===0)m.push({c:r,s:r,pts:slotPts(b,r),cap:false});else if(b[r]===2)m.push({c:r,s:r,pts:cap,cap:true})}
  if(h[J])for(let i=0;i<13;i++)if(b[i]===0)m.push({c:J,s:i,pts:slotPts(b,i),cap:false});
  return m.sort((x,y)=>y.pts-x.pts)}
function full(b){for(let i=0;i<13;i++)if(!b[i])return false;return true}
function empties(b){let n=0;for(let i=0;i<13;i++)if(!b[i])n++;return n}
function deckTot(st){if(!(st.dn>0))return 0;let t=0;for(const c of st.dk)t+=c;return t}
const live=(b,c)=>c===J||b[c]!==1;            // a card that can still be played (now or later)
function apply(st,p,mv){const b=st.b.slice(),h=[st.h[0].slice(),st.h[1].slice()],sc=st.sc.slice(),pd=st.pd.slice();
  h[p][mv.c]--;sc[p]+=mv.pts;
  if(mv.cap){h[p][J]++;b[mv.s]=1}            // card covers the Joker, Joker goes to hand, no draw
  else{b[mv.s]=mv.c===J?2:1;pd[p]++}         // normal play: draw 1 afterwards
  return {...st,b,h,sc,pd,passes:0,el:undefined}}
// Draw outcomes grouped: every live rank (slot empty or Joker), the Joker, and one "dead" bucket
// (ranks whose slot already holds a card can never be played again, so which dead rank is drawn never matters).
function outcomes(st){const o=[];let dead=0,dr=-1;
  for(let t=0;t<14;t++){const c=st.dk[t];if(!c)continue;
    if(t<13&&st.b[t]===1){dead+=c;if(dr<0||c>st.dk[dr])dr=t}else o.push([t,c])}
  if(dead)o.push([dr,dead]);return o}
function take(st,q,t){const dk=st.dk.slice();dk[t]--;const h=[st.h[0].slice(),st.h[1].slice()];h[q][t]++;return {...st,h,dk,dn:st.dn-1}}
function drawOne(st,q,t){const s=take(st,q,t);const pd=st.pd.slice();pd[q]--;return {...s,pd}}
// ---- trading rules ----
function canTrade(st,p,opt){const tl=st.tl?st.tl[p]:Infinity;
  return st.sc[p]>=Math.max(1,opt.tc)&&tl>0&&(opt.recycle?st.dn>0||st.dn===Infinity:deckTot(st)>0)}
// Pay, discard card c (before the replacement is drawn).
function discard(st,p,c,opt){const h=[st.h[0].slice(),st.h[1].slice()];h[p][c]--;const sc=st.sc.slice();sc[p]-=opt.tc;
  const tl=st.tl?st.tl.slice():[Infinity,Infinity];tl[p]--;let dk=st.dk,dn=st.dn;
  if(opt.recycle){dk=dk.slice();dk[c]++;if(Number.isFinite(dn))dn++}
  let el=st.el;if(p===0){el=(el||st.h[0]).slice();el[c]--}
  return {...st,h,sc,tl,dk,dn,el}}
function canTradeAll(st,p,opt){return deckTot(st)>0&&st.sc[p]>=(opt.allCost||0)&&(st.sc[p]>0||opt.allowAllAtZero!==false)}
// ---- values ----
function Phi(z){const t=1/(1+0.2316419*Math.abs(z)),d=0.3989422804*Math.exp(-z*z/2);
  const q=d*t*(0.31938153+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return z>0?1-q:q}
function term(st,opt){const D=st.sc[0]-st.sc[1];return opt.obj==='win'?(D>0?1:D<0?0:opt.tie):D}
function leaf(st,p,opt){
  const lead=st.sc[0]-st.sc[1]+opt.jb*(st.h[0][J]-st.h[1][J]);
  const E=empties(st.b),tempo=(p===0?1:-1)*CAL.mu[E],spread=CAL.sd[E];
  function score(x){
    if(opt.obj!=='win')return x;
    const lo=Phi((x+tempo-0.5)/spread),hi=Phi((x+tempo+0.5)/spread);
    return lo+opt.tie*(hi-lo);
  }
  if(!opt.jb||(!st.pd[0]&&!st.pd[1]))return score(lead);
  // Only Joker ownership affects a leaf. Sample Joker versus non-Joker
  // without replacement, resolving the older debt first as in val0.
  function average(x,first,second,stock,jokers,left){
    if((!first&&!second)||!stock||!left||!jokers)return score(x);
    const owner=first?p:1-p,bonus=owner===0?opt.jb:-opt.jb;
    const n=first?first-1:0,m=first?second:second-1;
    const withJ=average(x+bonus,n,m,stock-1,jokers-1,left-1);
    if(jokers===stock)return withJ;
    return (jokers*withJ+(stock-jokers)*average(x,n,m,stock-1,jokers,left-1))/stock;
  }
  return average(lead,st.pd[p],st.pd[1-p],deckTot(st),st.dk[J],st.dn);
}
// Exact values (full window) are cached for the length of one root analysis: trades reach the same positions
// by many routes (trade a then b, or b then a; different draws that leave the same hand).
const keyOf=(st,p,d)=>st.b.join('')+'|'+st.h[0].join(',')+'|'+st.h[1].join(',')+'|'+st.sc+'|'+st.pd+'|'+st.dk.join(',')+'|'+st.dn+'|'+st.passes+'|'+(st.tl||'')+'|'+p+d;
function val(st,p,d,a,b,opt){
  if((++PE.nodes&1023)===0&&Date.now()>PE.deadline)throw 'budget';
  if(finished(st,opt))return term(st,opt);            // game over: no Joker credit
  if(d===0)return leaf(st,p,opt);
  if(a===-Infinity&&b===Infinity&&PE.memo&&d>=2){const k=keyOf(st,p,d);let v=PE.memo.get(k);
    if(v===undefined){v=val0(st,p,d,a,b,opt);if(PE.memo.size>1500000)PE.memo.clear();PE.memo.set(k,v)}return v}
  return val0(st,p,d,a,b,opt)}
function val0(st,p,d,a,b,opt){
  // Resolve owed draws, oldest first: a draw the mover still owes is older than the one the other side
  // owes from the play it just made. Every draw happens before the next move, since hands are face up.
  for(const q of [p,1-p]){if(!st.pd[q])continue;
    const tot=deckTot(st);
    if(!tot){const pd=st.pd.slice();pd[q]=0;st={...st,pd};continue}
    let ev=0;for(const [t,c] of outcomes(st))ev+=c/tot*val(drawOne(st,q,t),p,d,-Infinity,Infinity,opt);
    return ev}
  const ms=movesFor(st.b,st.h[p],opt.cap);
  if(!ms.length)return stuck(st,p,d,a,b,opt);
  if(p===1&&opt.greedy)return val(apply(st,1,ms[0]),0,d-1,a,b,opt);      // greedy House: most points now
  if(p===0){let v=-Infinity;for(const m of ms){v=Math.max(v,val(apply(st,0,m),1,d-1,a,b,opt));if(v>a)a=v;if(a>=b)break}return v}
  let v=Infinity;for(const m of ms){v=Math.min(v,val(apply(st,1,m),0,d-1,a,b,opt));if(v<b)b=v;if(a>=b)break}return v}
// Inside the look-ahead, a side with no play either ends its turn or (if it may) trades one dead card and then plays
// the new card if it can. Further trades and Trade All are only weighed at the root.
function stuck(st,p,d,a,b,opt){const pick=p===0?Math.max:Math.min;
  let v=val({...st,passes:st.passes+1},1-p,d-1,a,b,opt);
  const c=st.h[p].findIndex(x=>x>0);
  if(c<0||!canTrade(st,p,opt))return v;
  const s1=discard(st,p,c,opt),tot=deckTot(s1);if(!tot)return v;
  let ev=0;for(const [t,n] of outcomes(s1)){const s2=take(s1,p,t);
    let best=val({...s2,passes:s2.passes+1},1-p,d-1,-Infinity,Infinity,opt);
    for(const m of movesFor(s2.b,s2.h[p],opt.cap))best=pick(best,val(apply(s2,p,m),1-p,d-1,-Infinity,Infinity,opt));
    ev+=n/tot*best}
  return pick(v,ev)}
function V(st,p,d,opt){return val(st,p,d,-Infinity,Infinity,opt)}
// Cards that can still be drawn. comp = {copies per rank, jokers}; disc = counts of discarded cards that left the game.
function deckFrom(b,h0,h1,comp,disc){const C=comp||{copies:4,jokers:4},dk=[];
  for(let r=0;r<13;r++)dk.push(Math.max(0,C.copies-(b[r]===1?1:0)-h0[r]-h1[r]-(disc?disc[r]:0)));
  let jk=0;for(const x of b)if(x===2)jk++;dk.push(Math.max(0,C.jokers-jk-h0[J]-h1[J]-(disc?disc[J]:0)));return dk}
// ---- root: every option of player 0 this turn ----
// Ranks worth trying to trade: each tradeable live rank and the Joker, plus one dead card (all dead cards are alike).
function tradeChoices(st){const el=st.el||st.h[0],o=[];let dead=-1;
  for(let c=0;c<14;c++){if(!(el[c]>0&&st.h[0][c]>0))continue;if(live(st.b,c))o.push(c);else if(dead<0)dead=c}
  if(dead>=0)o.unshift(dead);return o}
// Value of one single trade of card c: average over the draw of the best thing to do next, this same turn.
function tradeValue(st,c,d,level,opt){const s1=discard(st,0,c,opt),tot=deckTot(s1);let v=0,hit=0;
  for(const [t,n] of outcomes(s1)){const s2=take(s1,0,t);
    if(t===J?!full(s2.b):live(s2.b,t))hit+=n/tot;
    v+=n/tot*bestNext(s2,d,level+1,opt)}
  return {v,hit}}
// Best value of player 0's next step after a trade inside the search (only the maximum is needed, so later
// options are searched with the best value so far as a bound). Inside the search another trade is weighed only
// when the hand has no play, and Trade All is not weighed; the page re-solves after every real trade anyway.
function bestNext(st,d,level,opt){let a=-Infinity;const ms=movesFor(st.b,st.h[0],opt.cap);
  for(const m of ms)a=Math.max(a,val(apply(st,0,m),1,d-1,a,Infinity,opt));
  if(!ms.length)a=Math.max(a,val({...st,passes:st.passes+1,el:undefined},1,d-1,a,Infinity,opt));
  if(!ms.length&&level<opt.tradeDepth&&canTrade(st,0,opt))for(const c of tradeChoices(st))a=Math.max(a,tradeValue(st,c,d,level,opt).v);
  return a}
// Trade All & End Turn: every card in hand is replaced (exact odds over the new hand), the turn ends.
function allValue(st,d,opt){
  let s=st;const hand=st.h[0];
  if(opt.recycle){const dk=st.dk.map((c,i)=>c+hand[i]);s={...st,dk,dn:Number.isFinite(st.dn)?st.dn+hand.reduce((a,c)=>a+c,0):st.dn}}
  const tot=deckTot(s),n=Math.min(4,tot,s.dn),oc=outcomes(s),cnt=oc.map(x=>x[1]);
  const C=(a,b)=>{if(b<0||b>a)return 0;let r=1;for(let i=0;i<b;i++)r=r*(a-i)/(i+1);return r};
  const all=C(tot,n);let v=0,hit=0;const pick=Array(oc.length).fill(0);const sc=[st.sc[0]-(opt.allCost||0),st.sc[1]];
  const rec=(i,left)=>{if(i===oc.length){if(left)return;let pr=1;for(let j=0;j<oc.length;j++)pr*=C(cnt[j],pick[j]);pr/=all;
      const h=Array(14).fill(0),dk=s.dk.slice();
      oc.forEach(([t],j)=>{let x=pick[j];if(t<13&&s.b[t]===1){for(let r=0;r<13&&x;r++)if(s.b[r]===1){const y=Math.min(x,dk[r]);dk[r]-=y;h[r]+=y;x-=y}}else{h[t]+=x;dk[t]-=x}});
      if(movesFor(s.b,h,opt.cap).length)hit+=pr;
      v+=pr*V({...s,h:[h,s.h[1]],dk,sc,dn:s.dn-n,pd:[0,s.pd[1]],passes:0,el:undefined},1,d-1,opt);return}
    for(let x=0;x<=Math.min(left,cnt[i]);x++){pick[i]=x;rec(i+1,left-x)}pick[i]=0};
  rec(0,n);return {v,hit}}
// All options for player 0 at this point of its turn. level = single trades already made inside the search;
// opt.tradeDepth caps them (the user's real trades are not counted: the page re-solves after each one).
// only: optional Set of option keys to evaluate (the page deepens only options still close to the best).
function finished(st,opt){return (opt.endRule!=='passes'&&full(st.b))||((opt.endRule==='either'||opt.endRule==='passes')&&st.passes>=2)}
function optionKeys(st,opt){if(finished(st,opt))return [];const ms=movesFor(st.b,st.h[0],opt.cap),k=ms.map(m=>'p'+m.c+'_'+m.s);
  if(opt.tradeDepth>0&&canTrade(st,0,opt))for(const c of tradeChoices(st))k.push('t'+(live(st.b,c)?c:'d'));
  if(!ms.length){k.push('end');if(canTradeAll(st,0,opt))k.push('all')}return k}
function turnOptions(st,d,level,opt,only){if(finished(st,opt))return [];const out=[],ms=movesFor(st.b,st.h[0],opt.cap),want=k=>!only||only.has(k);
  for(const m of ms){const key='p'+m.c+'_'+m.s;if(want(key))out.push({type:'play',key,m,v:V(apply(st,0,m),1,d-1,opt)})}
  if(level<opt.tradeDepth&&canTrade(st,0,opt))for(const c of tradeChoices(st)){const key='t'+(live(st.b,c)?c:'d');
    if(want(key))out.push({type:'trade',key,c,dead:!live(st.b,c),...tradeValue(st,c,d,level,opt)})}
  if(!ms.length){if(want('end'))out.push({type:'end',key:'end',v:V({...st,passes:st.passes+1,el:undefined},1,d-1,opt),endsGame:(opt.endRule==='either'||opt.endRule==='passes')&&st.passes>=1});
    if(want('all')&&canTradeAll(st,0,opt))out.push({type:'all',key:'all',...allValue(st,d,opt)})}
  return out}
// Root entry. A draw the other side still owes happened before this turn: average over it first.
function rootOptions(st,d,opt,only){if(finished(st,opt))return [];const fresh=!PE.memo;if(fresh)PE.memo=new Map();
  try{return rootOptions0(st,d,opt,only)}finally{if(fresh)PE.memo=null}}
function rootOptions0(st,d,opt,only){
  if(st.pd[1]&&deckTot(st)){const tot=deckTot(st),acc=new Map();
    for(const [t,c] of outcomes(st))for(const o of rootOptions0(drawOne(st,1,t),d,opt,only)){const w=c/tot,a=acc.get(o.key);
      if(a){a.v+=w*o.v;if(o.hit!==undefined)a.hit+=w*o.hit}else acc.set(o.key,{...o,v:w*o.v,hit:o.hit===undefined?undefined:w*o.hit})}
    return [...acc.values()]}
  return turnOptions(st,d,0,opt,only)}
// Progressive deepening with a time budget (ms, counted after the first depth). Every option is valued at the first
// depth; each deeper pass re-values every play, and other options only while within `margin` of the best, so the options compared at
// the final depth were all searched equally deep. Options dropped earlier keep their shallower value (depth says which).
function solve(st,opt,depths,margin,budget,progress){const t0=Date.now(),byKey=new Map();let active=null,used=0;
  try{for(const d of depths){PE.deadline=used||progress?t0+budget:Infinity;PE.nodes=0;
      let r;try{r=rootOptions(st,d,opt,active)}catch(e){if(e!=='budget')throw e;break}
      for(const o of r)byKey.set(o.key,{...o,depth:d});used=d;
      if(progress)progress([...byKey.values()],used);
      const best=Math.max(...r.map(o=>o.v));active=d===1?null:new Set(r.filter(o=>o.type==='play'||o.v>=best-margin).map(o=>o.key))}}
  finally{PE.deadline=Infinity}
  return {res:[...byKey.values()],used}}
// Kept for callers that only want plays.
function rootMoves(st,d,opt){if(finished(st,opt))return [];return movesFor(st.b,st.h[0],opt.cap).map(m=>({m,v:V(apply(st,0,m),1,d-1,opt)}))}
return {J,PE,CAL,finished,optionKeys,solve,slotPts,movesFor,apply,val,V,deckFrom,rootMoves,rootOptions,turnOptions,
  outcomes,leaf,term,full,empties,canTrade,canTradeAll,discard,take,drawOne,tradeChoices,deckTot,Phi};
}
const PortauEngine=createPortauEngine();
const {slotPts,movesFor,apply,deckFrom}=PortauEngine;
if(typeof module!=='undefined')module.exports=PortauEngine;
