// Run with: node tests/run.js   (no dependencies)
const E=require('../js/engine.js'),F=require('./reference.js');
let failed=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)failed++};
let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;const ri=n=>Math.floor(rnd()*n);
// 1. Scoring rule on every possible board layout (2^13)
{let bad=0;const pts=(b,i)=>{let l=i-1,r=i+1;while(l>=0&&!b[l])l--;while(r<13&&!b[r])r++;if(l<0||r>12)return 2;return i-l===r-i?7:4};
 for(let m=0;m<8192;m++){const b=[];for(let i=0;i<13;i++)b.push((m>>i)&1);for(let i=0;i<13;i++)if(!b[i]&&E.slotPts(b,i)!==pts(b,i))bad++}
 ok(bad===0,'scoring matches the 2 / 4 / 7 rule on all 8192 layouts');
 ok(E.slotPts([1,0,1,0,0,0,0,0,0,0,0,0,0],1)===7&&E.slotPts([1,0,0,1,0,0,0,0,0,0,0,0,0],1)===4&&E.slotPts([1,0,0,0,0,0,0,0,0,0,0,0,0],5)===2,'spot checks');}
// 2. Move values against brute force
function randState(){const b=Array(13).fill(0);const filled=7+ri(4);
  [...Array(13).keys()].sort(()=>rnd()-.5).slice(0,filled).forEach(i=>b[i]=rnd()<.15?2:1);
  const used=Array(14).fill(0);for(let i=0;i<13;i++){if(b[i]===1)used[i]++;if(b[i]===2)used[13]++}
  const h=[Array(14).fill(0),Array(14).fill(0)];
  for(const p of [0,1]){let n=p===1&&rnd()<.3?3:4;while(n){const c=ri(14);if(used[c]>=4)continue;used[c]++;h[p][c]++;n--}}
  return {b,h,sc:[ri(20),ri(20)],pd:[0,h[1].reduce((a,c)=>a+c,0)<4?1:0],dk:E.deckFrom(b,h[0],h[1]),dn:rnd()<.25?ri(4):Infinity,passes:0}}
{let worst=0,n=0,exactFail=0;
 for(let it=0;it<60;it++){const st=randState();const opt={jb:[0,3][it%2],cap:[0,1][(it>>1)%2],greedy:it%5===0};
  for(const d of [2,3]){for(const g of E.rootMoves(st,d,opt)){const mv=[g.m.c,g.m.s,g.m.pts,g.m.cap?1:0];
    const base=st.pd[1]?F.draws({...st,pd:[0,0]},1):[[1,{...st,pd:[0,0]}]];
    const ref=base.reduce((a,[pr,s])=>a+pr*F.play(s,0,mv,opt.cap).reduce((x,[q,s2])=>x+q*F.value(s2,1,d-1,opt),0),0);
    const e=Math.abs(ref-g.v);n++;worst=Math.max(worst,e);if(e>(opt.jb?0.01:1e-9))exactFail++}}}
 ok(exactFail===0,`${n} move values match brute force (largest gap ${worst.toExponential(1)})`);}
// 3. No-play options (end turn, trade, redraw) against brute force
{let n=0,bad=0;
 for(let it=0;it<25;it++){let st;for(;;){const b=Array(13).fill(0);const e=[...Array(13).keys()].sort(()=>rnd()-.5).slice(0,1+ri(3));
    for(let i=0;i<13;i++)b[i]=e.includes(i)?0:(rnd()<.1?2:1);const dead=[];for(let r=0;r<13;r++)if(b[r]===1)dead.push(r);
    const h0=Array(14).fill(0);for(let k=0;k<4;k++)h0[dead[ri(dead.length)]]++;const h1=Array(14).fill(0);for(let k=0;k<4;k++)h1[ri(14)]++;
    if(Math.max(...h0)>3||E.movesFor(b,h0,0).length)continue;
    const h1n=h1.reduce((a,c)=>a+c,0);if(it%3===0&&h1n){h1[h1.findIndex(c=>c>0)]--}
    st={b,h:[h0,h1],sc:[3+ri(10),ri(15)],pd:[0,it%3===0?1:0],dk:E.deckFrom(b,h0,h1),dn:1+ri(2),passes:ri(2)};break}
  const opt={jb:0,cap:it%2,greedy:false},k=1,tc=1+it%2,o=E.stuckOptions(st,k,opt,tc,true),diff=st.sc[0]-st.sc[1];
  const bases=st.pd[1]?F.draws({...structuredClone(st),pd:[0,0]},1):[[1,{...structuredClone(st),pd:[0,0]}]];
  const avg=f=>bases.reduce((a,[pr,s])=>a+pr*f(s),0);
  const endR=s=>{const c=structuredClone(s);c.passes++;return F.value(c,1,k,opt)};
  const chk=(a,b)=>{n++;if(Math.abs(a-b)>1e-9)bad++};
  chk(o.end,avg(s=>endR(s))-diff);
  if(o.trade!==undefined)chk(o.trade,avg(st=>{const s1=structuredClone(st);s1.h[0][s1.h[0].findIndex(c=>c>0)]--;s1.sc[0]-=tc;let ev=0;
    for(const [pr,s2] of F.draws(s1,0)){let best=endR(s2);for(const mv of F.legal(s2.b,s2.h[0],opt.cap))best=Math.max(best,F.play(s2,0,mv,opt.cap).reduce((a,[q,s3])=>a+q*F.value(s3,1,k,opt),0));ev+=pr*best}
    return ev})-diff);
  if(o.redraw!==undefined)chk(o.redraw,avg(st=>{let layer=[[1,{...structuredClone(st),h:[Array(14).fill(0),st.h[1].slice()]}]];
    for(let i=0;i<Math.min(4,st.dn);i++){const nx=[];for(const [p,s] of layer)for(const [q,s2] of F.draws(s,0))nx.push([p*q,s2]);layer=nx}
    let ev=0;for(const [p,s] of layer){s.passes=0;ev+=p*F.value(s,1,k,opt)}return ev})-diff)}
 ok(bad===0,`${n} no-play option values match brute force`);}
console.log(failed?`\n${failed} check(s) failed`:'\nall checks passed');process.exit(failed?1:0);
