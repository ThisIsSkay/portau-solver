// Rule-based playbooks a person can follow, tested in full matches. bookX = the Quick rules in the README.
// node tests/playbook.js <policyA> <policyB> games [seed]   (book* policies plus every policy in selfplay.js)
const S=require('./selfplay.js');const {E,P,cnt,reply,dead,tradable}=S;
// junk cards to trade, in order: dead, duplicate copy, (optionally) worth only 2 now, (optionally) House holds same rank
function junk(G,p,fresh,o){const h=G.h[p],out=[];
  for(const x of h)if(dead(G,x)&&tradable(G,p,fresh,x))out.push([0,x]);
  if(o.dup)for(const x of new Set(h))if(x!==13&&!dead(G,x)&&h.filter(y=>y===x).length>1&&tradable(G,p,fresh,x))out.push([1,x]);
  if(o.two)for(const x of new Set(h))if(x!==13&&G.b[x]===0&&E.slotPts(G.b,x)===2&&tradable(G,p,fresh,x))out.push([2,x]);
  if(o.race)for(const x of new Set(h))if(x!==13&&G.b[x]===0&&G.h[1-p].includes(x)&&tradable(G,p,fresh,x))out.push([3,x]);
  return out.sort((a,b)=>a[0]-b[0]).map(a=>a[1])}
function book(o){return (G,p,ms,fresh)=>{
  const best7=ms.some(m=>m.pts===7);
  if(G.sc[p]>=(o.min||1)&&G.deck.length&&fresh.length<(o.max??4)&&E.empties(G.b)>=(o.minE||0)){
    const j=junk(G,p,fresh,o);if(j.length&&!(o.keep7&&best7&&fresh.length>=1))return {type:'trade',c:j[0]}}
  if(!ms.length)return null;
  let c=ms.filter(m=>m.c!==13||m.pts===7||o.jkFree);if(!c.length)c=ms;
  if(o.cap!=null){const nc=c.filter(m=>!m.cap),bestOther=nc.length?Math.max(...nc.map(m=>m.pts-reply(G,p,m))):-99;
    const cp=c.filter(m=>m.cap);if(cp.length&&bestOther<=o.cap)return {type:'play',m:cp[0]};if(nc.length)c=nc}
  return {type:'play',m:S.bestBy(c,m=>m.pts-(o.noDeny?0:reply(G,p,m)))}}}
P.bookA=book({});                         // trade dead cards, then deny+hold
P.bookB=book({dup:true});                 // + duplicates
P.bookC=book({dup:true,two:true});        // + cards worth only 2
P.bookD=book({dup:true,race:true});
P.bookE=book({dup:true,cap:0});           // capture a Joker when nothing else nets more than 0
P.bookF=book({dup:true,cap:2});
P.bookG=book({dup:true,max:1});           // at most one trade a turn
P.bookH=book({dup:true,max:2});
P.bookI=book({dup:true,min:3});           // only trade with 3+ points
P.bookJ=book({dup:true,noDeny:true});
P.bookK=book({dup:true,jkFree:true});
P.bookL=book({dup:true,two:true,cap:2});
P.bookM=book({dup:true,max:1,cap:0});
P.bookN=book({dup:true,max:1,cap:0,min:2});
P.bookO=book({max:1,cap:0});
P.bookP=book({dup:true,max:1,cap:0,keep7:true});
P.bookQ=book({dup:true,max:1,cap:-1});

// 7-slots: empty slots with equal gaps either side
const sevens=b=>{const o=[];for(let i=0;i<13;i++)if(!b[i]&&E.slotPts(b,i)===7)o.push(i);return o};
function after(G,m){const b=G.b.slice();b[m.s]=m.c===13&&!m.cap?2:1;return b}
// tiebreaks among plays with the same (points - House reply)
const TB={
  fewer7:(G,p,m)=>-sevens(after(G,m)).length,
  mine7:(G,p,m)=>{const b=after(G,m),me=G.h[p].slice();me.splice(me.indexOf(m.c),1);const opp=G.h[1-p];
    return sevens(b).filter(i=>(me.includes(i)||me.includes(13))&&!opp.includes(i)&&!opp.includes(13)).length},
  edge:(G,p,m)=>Math.abs(m.s-6),
};
function book2(o){const base=book(o);return (G,p,ms,fresh)=>{
  // late game: clear every dead card before playing
  if(o.lateAll&&E.empties(G.b)<=o.lateAll&&G.sc[p]>=1&&G.deck.length){const d=G.h[p].find(x=>dead(G,x)&&tradable(G,p,fresh,x));if(d!==undefined)return {type:'trade',c:d}}
  // only play is a capture: trade dead/duplicate cards first
  if(o.capLast&&ms.length&&ms.every(m=>m.cap)&&G.sc[p]>=1&&G.deck.length){const j=junk(G,p,fresh,{dup:true});if(j.length)return {type:'trade',c:j[0]}}
  const a=base(G,p,ms,fresh);
  if(o.tb&&a&&a.type==='play'&&!a.m.cap){const net=m=>m.pts-reply(G,p,m);const v=net(a.m);
    const same=ms.filter(m=>!m.cap&&(m.c!==13||m.pts===7||a.m.c===13)&&net(m)===v);
    let best=-1e9,out=[];for(const m of same){const t=TB[o.tb](G,p,m);if(t>best){best=t;out=[m]}else if(t===best)out.push(m)}
    return {type:'play',m:S.pick(out)}}
  return a}}
const Q={dup:true,max:1,cap:-1};
P.bookR=book2({...Q,tb:'fewer7'});P.bookS=book2({...Q,tb:'mine7'});P.bookE2=book2({...Q,tb:'edge'});
P.bookT=book2({...Q,lateAll:4});P.bookU=book2({...Q,capLast:true});P.bookV=book2({...Q,lateAll:4,capLast:true});
P.bookW=book2({...Q,lateAll:3,capLast:true,tb:'mine7'});
P.bookX=book2({...Q,tb:'edge'});P.bookY=book2({dup:true,max:1,cap:-1,tb:'edge',noDup:1});
if(require.main===module){const [,,A,B,N='2000',sd='5']=process.argv;S.setSeed(+sd);
  let w=0,t=0,diff=0;const n=+N,t0=Date.now();
  for(let g=0;g<n;g++){const r=S.game([A,B],g%2),d=r.sc[0]-r.sc[1];diff+=d;if(d>0)w++;else if(!d)t++}
  console.log(`${A} vs ${B}: ${A} wins ${(100*(w+t/2)/n).toFixed(1)}% of ${n}, avg lead ${(diff/n).toFixed(2)} (${((Date.now()-t0)/n).toFixed(1)} ms/game)`)}
module.exports={book,junk};
