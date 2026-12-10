// Portau engine. Board b: 13 slots, 0 empty, 1 rank card, 2 Joker. Hands h[p]: counts[14], index 13 = Joker.
// State st: {b,h:[h0,h1],sc:[s0,s1],pd:[draws owed 0,1],dk:counts[14] of unseen cards,dn:cards left in deck (Infinity = unknown),passes}
// Values are always from player 0's side: score[0] - score[1].
const J=13;
const PE={nodes:0,deadline:Infinity};
function slotPts(b,i){let L=-1,R=-1;for(let k=i-1;k>=0;k--)if(b[k]){L=k;break}for(let k=i+1;k<13;k++)if(b[k]){R=k;break}
  if(L<0||R<0)return 2;return (i-L)===(R-i)?7:4}
function movesFor(b,h,cap){const m=[];
  for(let r=0;r<13;r++){if(!h[r])continue;if(b[r]===0)m.push({c:r,s:r,pts:slotPts(b,r),cap:false});else if(b[r]===2)m.push({c:r,s:r,pts:cap,cap:true})}
  if(h[J])for(let i=0;i<13;i++)if(b[i]===0)m.push({c:J,s:i,pts:slotPts(b,i),cap:false});
  return m.sort((x,y)=>y.pts-x.pts)}
function full(b){for(let i=0;i<13;i++)if(!b[i])return false;return true}
function deckTot(st){if(!(st.dn>0))return 0;let t=0;for(const c of st.dk)t+=c;return t}
function apply(st,p,mv){const b=st.b.slice(),h=[st.h[0].slice(),st.h[1].slice()],sc=st.sc.slice(),pd=st.pd.slice();
  h[p][mv.c]--;sc[p]+=mv.pts;
  if(mv.cap){h[p][J]++;b[mv.s]=1}            // card covers the Joker, Joker goes to hand, no draw
  else{b[mv.s]=mv.c===J?2:1;pd[p]++}         // normal play: draw 1 afterwards
  return {b,h,sc,pd,dk:st.dk,dn:st.dn,passes:0}}
// Draw outcomes grouped: every live rank (slot empty or Joker), the Joker, and one "dead" bucket
// (ranks whose slot already holds a card can never be played again, so which dead rank is drawn never matters).
function outcomes(st){const o=[];let dead=0,dr=-1;
  for(let t=0;t<14;t++){const c=st.dk[t];if(!c)continue;
    if(t<13&&st.b[t]===1){dead+=c;if(dr<0||c>st.dk[dr])dr=t}else o.push([t,c])}
  if(dead)o.push([dr,dead]);return o}
function drawOne(st,q,t){const dk=st.dk.slice();dk[t]--;const h=[st.h[0].slice(),st.h[1].slice()];h[q][t]++;const pd=st.pd.slice();pd[q]--;
  return {...st,h,dk,pd,dn:st.dn-1}}
function leaf(st,opt){let v=st.sc[0]-st.sc[1];
  let j0=st.h[0][J],j1=st.h[1][J];const tot=deckTot(st);
  if(tot){const pj=st.dk[J]/tot;j0+=st.pd[0]*pj;j1+=st.pd[1]*pj}   // owed draws that were never resolved
  return v+opt.jb*(j0-j1)}
function val(st,p,d,a,b,opt){
  if((++PE.nodes&1023)===0&&Date.now()>PE.deadline)throw 'budget';
  if(full(st.b)||st.passes>=2)return st.sc[0]-st.sc[1];          // game over: no Joker credit
  if(d===0)return leaf(st,opt);
  // Resolve owed draws, oldest first: a draw the mover still owes is older than the one the other side
  // owes from the play it just made. Every draw happens before the next move, since hands are face up.
  // A draw for someone who never moves again inside the look-ahead only matters through the Joker credit,
  // so it is left to leaf() as an expectation unless the deck is nearly out.
  for(const q of [p,1-p]){if(!st.pd[q])continue;
    const tot=deckTot(st);
    if(!tot){const pd=st.pd.slice();pd[q]=0;st={...st,pd};continue}
    if(q!==p&&d<2&&st.dn>=3)continue;
    let ev=0;for(const [t,c] of outcomes(st))ev+=c/tot*val(drawOne(st,q,t),p,d,-Infinity,Infinity,opt);
    return ev}
  const ms=movesFor(st.b,st.h[p],opt.cap);
  if(!ms.length)return val({...st,passes:st.passes+1},1-p,d-1,a,b,opt);   // stuck: turn passes
  if(p===1&&opt.greedy)return val(apply(st,1,ms[0]),0,d-1,a,b,opt);      // greedy House: most points now
  if(p===0){let v=-Infinity;for(const m of ms){v=Math.max(v,val(apply(st,0,m),1,d-1,a,b,opt));if(v>a)a=v;if(a>=b)break}return v}
  let v=Infinity;for(const m of ms){v=Math.min(v,val(apply(st,1,m),0,d-1,a,b,opt));if(v<b)b=v;if(a>=b)break}return v}
function V(st,p,d,opt){return val(st,p,d,-Infinity,Infinity,opt)}
function deckFrom(b,h0,h1){const dk=[];for(let r=0;r<13;r++)dk.push(Math.max(0,4-(b[r]===1?1:0)-h0[r]-h1[r]));
  let jk=0;for(const x of b)if(x===2)jk++;dk.push(Math.max(0,4-jk-h0[J]-h1[J]));return dk}
// Root: value of every legal play for player 0, after which d-1 more plays are searched.
function rootMoves(st,d,opt){return movesFor(st.b,st.h[0],opt.cap).map(m=>({m,v:V(apply(st,0,m),1,d-1,opt)}))}
// Player 0 has no legal play: compare ending the turn, trading one card, redrawing the hand.
// k = plays searched after this turn ends (same horizon for all three).
function stuckOptions(st,k,opt,tc,canTrade){
  // A draw the other side still owes happened before this turn: resolve it first.
  if(st.pd[1]&&deckTot(st)){const tot=deckTot(st),acc={};
    for(const [t,c] of outcomes(st)){const o=stuckOptions(drawOne(st,1,t),k,opt,tc,canTrade);
      for(const key in o)acc[key]=typeof o[key]==='number'?(acc[key]||0)+c/tot*o[key]:o[key]}
    return acc}
  const out={},tot=deckTot(st),diff=st.sc[0]-st.sc[1];
  const endV=s=>V({...s,passes:s.passes+1},1,k,opt);
  out.end=endV(st)-diff;out.endsGame=st.passes>=1;
  const handN=st.h[0].reduce((a,c)=>a+c,0);
  if(canTrade&&tot&&handN&&st.sc[0]>=tc){const h=st.h[0].slice();h[h.findIndex(c=>c>0)]--;
    const s1={...st,h:[h,st.h[1]],sc:[st.sc[0]-tc,st.sc[1]]};let ev=0,pp=0;
    for(const [t,c] of outcomes(s1)){const s2=drawOne({...s1,pd:[1,s1.pd[1]]},0,t);const ms=movesFor(s2.b,s2.h[0],opt.cap);
      let best=endV(s2);                                   // a dead draw ends the turn
      if(ms.length){pp+=c/tot;for(const m of ms)best=Math.max(best,V(apply(s2,0,m),1,k,opt))}
      ev+=c/tot*best}
    out.trade=ev-diff;out.tradeP=pp}
  if(tot&&st.dn>=1){const n=Math.min(4,tot,st.dn),oc=outcomes(st),cnt=oc.map(x=>x[1]);
    const C=(a,b)=>{if(b<0||b>a)return 0;let r=1;for(let i=0;i<b;i++)r=r*(a-i)/(i+1);return r};
    const all=C(tot,n);let ev=0,pp=0;const pick=Array(oc.length).fill(0);
    const rec=(i,left)=>{if(i===oc.length){if(left)return;let pr=1;for(let j=0;j<oc.length;j++)pr*=C(cnt[j],pick[j]);pr/=all;
        const h=Array(14).fill(0),dk=st.dk.slice();
        oc.forEach(([t],j)=>{let x=pick[j];if(t<13&&st.b[t]===1){for(let r=0;r<13&&x;r++)if(st.b[r]===1){const y=Math.min(x,dk[r]);dk[r]-=y;h[r]+=y;x-=y}}else{h[t]+=x;dk[t]-=x}});
        if(movesFor(st.b,h,opt.cap).length)pp+=pr;
        ev+=pr*V({...st,h:[h,st.h[1]],dk,dn:st.dn-n,pd:[0,st.pd[1]],passes:0},1,k,opt);return}
      for(let x=0;x<=Math.min(left,cnt[i]);x++){pick[i]=x;rec(i+1,left-x)}pick[i]=0};
    rec(0,n);out.redraw=ev-diff;out.redrawP=pp}
  return out}
if(typeof module!=='undefined')module.exports={J,PE,slotPts,movesFor,apply,val,V,deckFrom,rootMoves,stuckOptions,outcomes,leaf,full};
