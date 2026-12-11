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
function value(s,p,d,o){if((o.endRule!=='passes'&&s.b.every(x=>x))||((o.endRule==='either'||o.endRule==='passes')&&s.passes>=2))return term(s,o);
  if(d===0)return leaf(s,p,o);
  const ms=legal(s.b,s.h[p],o.cap);
  const pass=n=>{const c=structuredClone(n);c.passes++;return value(c,1-p,d-1,o)};
  const after=mv=>ev(play(s,p,mv),n=>value(n,1-p,d-1,o));
  if(!ms.length){let v=pass(s);const c=s.h[p].findIndex(x=>x>0);
    if(c>=0&&mayTrade(s,p,o)){const t=ev(draws(discard(s,p,c,o),p),n=>{let best=pass(n);
        for(const mv of legal(n.b,n.h[p],o.cap))best=pick(p)(best,ev(play(n,p,mv),m=>value(m,1-p,d-1,o)));return best});
      v=pick(p)(v,t)}
    return v}
  if(p===1&&o.greedy){let b=ms[0];for(const m of ms)if(m[2]>b[2])b=m;return after(b)}
  return pick(p)(...ms.map(after))}
// All options of player 0 this turn, keyed like the engine's: p<card>_<slot>, t<rank>, td (any dead card), end, all.
function options(s,d,level,o){const out={},ms=legal(s.b,s.h[0],o.cap);
  for(const mv of ms)out['p'+mv[0]+'_'+mv[1]]=ev(play(s,0,mv),n=>value(n,1,d-1,o));
  const el=s.el||s.h[0];
  if(level<o.tradeDepth&&(level===0||!ms.length)&&mayTrade(s,0,o))for(let c=0;c<14;c++)if(el[c]>0&&s.h[0][c]>0){
    const v=ev(draws(discard(s,0,c,o),0),n=>Math.max(...Object.values(options(n,d,level+1,o))));
    const key=c===J||s.b[c]!==1?'t'+c:'td';
    if(key==='td'&&out.td!==undefined&&Math.abs(out.td-v)>1e-9)out.tdMismatch=true;   // dead cards must all be alike
    out[key]=v}
  if(!ms.length){const c=structuredClone(s);c.passes++;out.end=value(c,1,d-1,o);
    if(level===0&&tot(s)>0&&s.sc[0]>=(o.allCost||0)&&(s.sc[0]>0||o.allowAllAtZero!==false)){let n0=structuredClone(s);n0.sc[0]-=o.allCost||0;
      if(o.recycle){for(let t=0;t<14;t++)n0.dk[t]+=s.h[0][t];if(Number.isFinite(n0.dn))n0.dn+=s.h[0].reduce((a,x)=>a+x,0)}
      n0.h[0]=Array(14).fill(0);let layer=[[1,n0]];const k=Math.min(4,tot(n0),n0.dn);
      for(let i=0;i<k;i++){const nx=[];for(const [pr,x] of layer)for(const [q,y] of draws(x,0))nx.push([pr*q,y]);layer=nx}
      out.all=ev(layer,n=>{n.passes=0;return value(n,1,d-1,o)})}}
  return out}
// Root: a draw the House still owes is resolved first.
function rootOptions(s,d,o){if((o.endRule!=='passes'&&s.b.every(Boolean))||((o.endRule==='either'||o.endRule==='passes')&&s.passes>=2))return {};
  if(s.pd[1]){const base=structuredClone(s);base.pd=[0,0];const acc={};
    for(const [pr,n] of draws(base,1)){const r=options(n,d,0,o);for(const k in r)acc[k]=(acc[k]||0)+pr*r[k]}return acc}
  return options(s,d,0,o)}
module.exports={value,legal,play,draws,options,rootOptions};
