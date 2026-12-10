// Independent, deliberately simple solver used only by the tests.
// Independent brute force: every draw resolved right after the play, per rank, plain expectimax, no pruning.
const J=13;
function pts(b,i){let l=i-1,r=i+1;while(l>=0&&!b[l])l--;while(r<13&&!b[r])r++;if(l<0||r>12)return 2;return i-l===r-i?7:4}
function legal(b,h,cap){const out=[];for(let r=0;r<13;r++)if(h[r]>0){if(b[r]===0)out.push([r,r,pts(b,r),0]);else if(b[r]===2)out.push([r,r,cap,1])}
  if(h[J]>0)for(let i=0;i<13;i++)if(b[i]===0)out.push([J,i,pts(b,i),0]);return out}
function draws(s,q){// list of [prob,state]
  const tot=s.dk.reduce((a,c)=>a+c,0);if(!(s.dn>0)||tot===0)return [[1,s]];const o=[];
  for(let t=0;t<14;t++)if(s.dk[t]>0){const n=structuredClone(s);n.dk[t]--;n.h[q][t]++;n.dn=s.dn-1;o.push([s.dk[t]/tot,n])}return o}
function play(s,p,mv,cap){const n=structuredClone(s);const [c,i,pt,isCap]=mv;n.h[p][c]--;n.sc[p]+=pt;n.passes=0;
  if(isCap){n.h[p][J]++;n.b[i]=1;return [[1,n]]}n.b[i]=c===J?2:1;return draws(n,p)}
function value(s,p,d,o){if(s.b.every(x=>x)||s.passes>=2)return s.sc[0]-s.sc[1];
  if(d===0)return s.sc[0]-s.sc[1]+o.jb*(s.h[0][J]-s.h[1][J]);
  const ms=legal(s.b,s.h[p],o.cap);
  if(!ms.length){const n=structuredClone(s);n.passes++;return value(n,1-p,d-1,o)}
  const ev=mv=>play(s,p,mv,o.cap).reduce((a,[pr,n])=>a+pr*value(n,1-p,d-1,o),0);
  if(p===1&&o.greedy){let b=ms[0];for(const m of ms)if(m[2]>b[2])b=m;return ev(b)}
  const vs=ms.map(ev);return p===0?Math.max(...vs):Math.min(...vs)}
module.exports={value,legal,play,draws};
