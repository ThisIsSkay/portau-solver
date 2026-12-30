// Independent, deliberately simple solver used only by the tests: plain expectimax, no pruning, every draw resolved
// right away card by card (no grouping), every tradeable rank tried separately.
const J=13;
const {CAL,Phi}=require('../js/engine.js');   // only the leaf calibration table is shared
function pts(b,i){let l=i-1,r=i+1;while(l>=0&&!b[l])l--;while(r<13&&!b[r])r++;if(l<0||r>12)return 2;return i-l===r-i?7:4}
function legal(b,h,cap){const out=[];for(let r=0;r<13;r++)if(h[r]>0){if(b[r]===0)out.push([r,r,pts(b,r),0]);else if(b[r]===2)out.push([r,r,cap,1])}
  if(h[J]>0)for(let i=0;i<13;i++)if(b[i]===0)out.push([J,i,pts(b,i),0]);return out}
const tot=s=>s.dn>0?s.dk.reduce((a,c)=>a+c,0):0;
function draws(s,q){// list of [prob,state]
  const T=tot(s);if(T===0)return [[1,s]];const o=[];
  for(let t=0;t<14;t++)if(s.dk[t]>0){const n=structuredClone(s);n.dk[t]--;n.h[q][t]++;n.dn=s.dn-1;o.push([s.dk[t]/T,n])}return o}
function play(s,p,mv){const n=structuredClone(s);const [c,i,pt,isCap]=mv;n.h[p][c]--;n.sc[p]+=pt;n.passes=0;
  if(isCap){n.h[p][J]++;n.b[i]=1;return [[1,n]]}n.b[i]=c===J?2:1;return draws(n,p)}
const mayTrade=(s,p,o)=>s.sc[p]>=Math.max(1,o.tc)&&s.tl[p]>0&&(o.recycle?s.dn>0:tot(s)>0);
function discard(s,p,c,o){const n=structuredClone(s);n.h[p][c]--;n.sc[p]-=o.tc;n.tl[p]--;if(o.recycle){n.dk[c]++;if(Number.isFinite(n.dn))n.dn++}
  if(p===0&&n.el)n.el[c]--;return n}
function term(s,o){const D=s.sc[0]-s.sc[1];return o.obj==='win'?(D>0?1:D<0?0:o.tie):D}
function leaf(s,p,o){const x=s.sc[0]-s.sc[1]+o.jb*(s.h[0][J]-s.h[1][J]);if(o.obj!=='win')return x;
  const e=s.b.filter(v=>!v).length,z=x+(p===0?1:-1)*CAL.mu[e],sd=CAL.sd[e],lo=Phi((z-0.5)/sd),hi=Phi((z+0.5)/sd);return lo+o.tie*(hi-lo)}
const pick=p=>p===0?Math.max:Math.min;
const ev=(list,f)=>list.reduce((a,[pr,n])=>a+pr*f(n),0);
// Results are remembered for the length of one root call (the same position is reached by many orders of draws);
// this changes nothing but speed.
let M=null;const memo=(k,f)=>{if(!M)return f();let v=M.get(k);if(v===undefined){v=f();M.set(k,v)}return v};
const key=(s,...x)=>JSON.stringify([s.b,s.h,s.sc,s.dk,s.dn,s.tl,s.el,...x]);
function value(s,p,d,o){return d>0?memo(key(s,'v',p,d),()=>value0(s,p,d,o)):value0(s,p,d,o)}
function value0(s,p,d,o){if(s.b.every(x=>x))return term(s,o);
  if(d===0)return leaf(s,p,o);
  const ms=legal(s.b,s.h[p],o.cap);
  if(ms.length)return best(s,p,d,o,ms);
  return stuck(s,p,d,o,s.h[p].slice())}
const mayAll=(s,p,o)=>tot(s)>0&&s.sc[p]>=(o.allCost||0);
// Trade All & End Turn for side p: the hand is discarded, up to 4 new cards drawn, the turn ends.
function tradeAll(s,p,d,o){let n0=structuredClone(s);n0.sc[p]-=o.allCost||0;
  if(o.recycle){for(let t=0;t<14;t++)n0.dk[t]+=s.h[p][t];if(Number.isFinite(n0.dn))n0.dn+=s.h[p].reduce((a,x)=>a+x,0)}
  n0.h[p]=Array(14).fill(0);const k=Math.min(4,tot(n0),n0.dn);
  // when the search stops right after, only the number of Jokers drawn matters to the leaf: hypergeometric odds
  if(d===1){const T=tot(n0),JK=n0.dk[J],C=(a,b)=>{if(b<0||b>a)return 0;let r=1;for(let i=0;i<b;i++)r=r*(a-i)/(i+1);return r};let v=0;
    for(let j=0;j<=k;j++){const pr=C(JK,j)*C(T-JK,k-j)/C(T,k);if(!pr)continue;const n=structuredClone(n0);n.h[p][J]=j;n.passes=0;v+=pr*value(n,1-p,0,o)}
    return v}
  let layer=[[1,n0]];
  // draw the new hand card by card; the same hand reached in another order is one state (only speed changes)
  for(let i=0;i<k;i++){const nx=new Map();for(const [pr,x] of layer)for(const [q,y] of draws(x,p)){const kk=JSON.stringify([y.h[p],y.dk,y.dn]),e=nx.get(kk);
    if(e)e[0]+=pr*q;else nx.set(kk,[pr*q,y])}layer=[...nx.values()]}
  return ev(layer,n=>{n.passes=0;return value(n,1-p,d-1,o)})}
// A side with a play must play (the greedy House takes the most points now).
function best(s,p,d,o,ms){const after=mv=>ev(play(s,p,mv),n=>value(n,1-p,d-1,o));
  if(p===1&&o.greedy){let b=ms[0];for(const m of ms)if(m[2]>b[2])b=m;return after(b)}
  return pick(p)(...ms.map(after))}
// A side with no play must trade, one card at a time, each card it held at the start of the turn once (el: those it
// still holds), until a draw fits, which it must then play, or it can't trade any more; only then does the turn pass.
function stuck(s,p,d,o,el){return memo(key(s,'s',p,d,el),()=>stuck0(s,p,d,o,el))}
function stuck0(s,p,d,o,el){const c=el.findIndex((x,i)=>x>0&&s.h[p][i]>0),vs=[];
  if(c>=0&&mayTrade(s,p,o)){const el2=el.slice();el2[c]--;
    vs.push(ev(draws(discard(s,p,c,o),p),n=>{const ms=legal(n.b,n.h[p],o.cap);return ms.length?best(n,p,d,o,ms):stuck(n,p,d,o,el2)}))}
  // or Trade All & End Turn, also after single trades (its new hand judged by the leaf; as the engine, only while at most
  // 7 kinds of card can be drawn: each playable rank, the Joker, any dead card)
  let kinds=0,deadK=0;for(let t=0;t<14;t++)if(s.dk[t]>0){if(t<13&&s.b[t]===1)deadK=1;else kinds++}
  if(mayAll(s,p,o)&&kinds+deadK<=7)vs.push(tradeAll(s,p,1,o));
  if(vs.length)return pick(p)(...vs);
  const n=structuredClone(s);n.passes++;return value(n,1-p,d-1,o)}
// All options of player 0 this turn, keyed like the engine's: p<card>_<slot>, t<rank>, td (any dead card), end, all.
// level = trades already made this turn. A trade by choice is weighed only as the first step (if o.tradeDepth > 0):
// after a trade a playable card must be played. With no play, trading is forced while possible, and the turn can be
// ended only when it is not.
function options(s,d,level,o){return level?memo(key(s,'o',d,level),()=>options0(s,d,level,o)):options0(s,d,level,o)}
function options0(s,d,level,o){const out={},ms=legal(s.b,s.h[0],o.cap);
  for(const mv of ms)out['p'+mv[0]+'_'+mv[1]]=ev(play(s,0,mv),n=>value(n,1,d-1,o));
  const el=s.el||s.h[0],base=s.el?s:{...s,el:s.h[0].slice()};   // cards drawn this turn can't be traded
  const can=mayTrade(s,0,o)&&el.some((x,c)=>x>0&&s.h[0][c]>0),forced=!ms.length&&can;
  if(can&&(forced||(level===0&&o.tradeDepth>0)))for(let c=0;c<14;c++)if(el[c]>0&&s.h[0][c]>0){
    const v=ev(draws(discard(base,0,c,o),0),n=>Math.max(...Object.entries(options(n,d,level+1,o)).filter(([k])=>k!=='tdMismatch').map(([,x])=>x)));
    const key=c===J||s.b[c]!==1?'t'+c:'td';
    if(key==='td'&&out.td!==undefined&&Math.abs(out.td-v)>1e-9)out.tdMismatch=true;   // dead cards must all be alike
    out[key]=v}
  if(!ms.length){if(mayAll(s,0,o))out.all=tradeAll(s,0,level?1:d,o);   // after a trade: its new hand judged by the leaf
    else if(!forced){const c=structuredClone(s);c.passes++;out.end=value(c,1,d-1,o)}}
  return out}
// Root: a draw the House still owes is resolved first.
function rootOptions(s,d,o){M=new Map();try{return rootOptions0(s,d,o)}finally{M=null}}
function rootOptions0(s,d,o){if(s.pd[1]){const base=structuredClone(s);base.pd=[0,0];const acc={};
    for(const [pr,n] of draws(base,1)){const r=options(n,d,0,o);for(const k in r)acc[k]=(acc[k]||0)+pr*r[k]}return acc}
  return options(s,d,0,o)}
module.exports={value,legal,play,draws,options,rootOptions};
