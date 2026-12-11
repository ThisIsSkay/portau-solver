// Full-game self-play: policies play complete matches (ends only when all 13 slots are full).
// Usage: node tests/selfplay.js A B games [seed]   policies: greedy, house (like the in-game House), holdjk, deny, denyhold, capfirst, nocap, tradeearly, solver1-4, solver2g/3g/4g (assume a greedy House), solver2L/3L/4L (learned leaf), solver2nt/3nt (no trades)
const E=require('../js/engine.js');
const [,,PA='greedy',PB='greedy',NG='200',SEED='7']=process.argv;
let seed=+SEED;const setSeed=x=>{seed=x};const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
const OPT={jb:+(process.env.JB??3),cap:0,greedy:false,obj:'win',tie:0.5,tc:1,recycle:false,allCost:0,tradeDepth:1};
const cnt=x=>{const c=Array(14).fill(0);x.forEach(r=>c[r]++);return c};
const pick=a=>a[Math.floor(rnd()*a.length)];
const tradable=(G,p,fresh,x)=>G.h[p].filter(y=>y===x).length>fresh.filter(y=>y===x).length;
// G: game {b,h:[[..],[..]],sc,deck,disc}
function view(G,p,fresh){const h0=cnt(G.h[p]),h1=cnt(G.h[1-p]);
  const el=h0.slice();fresh.forEach(c=>el[c]--);
  return {b:G.b.slice(),h:[h0,h1],sc:[G.sc[p],G.sc[1-p]],pd:[0,0],dk:E.deckFrom(G.b,h0,h1,{copies:4,jokers:4},G.disc),
    dn:G.deck.length,passes:0,el,tl:[Infinity,Infinity]}}
function bestBy(ms,f){let bv=-Infinity,out=[];for(const m of ms){const v=f(m);if(v>bv+1e-9){bv=v;out=[m]}else if(Math.abs(v-bv)<=1e-9)out.push(m)}return pick(out)}
// opponent's best immediate reply points after my move
function reply(G,p,m){const st=E.apply(view(G,p,[]),0,m);const ms=E.movesFor(st.b,st.h[1],0);return ms.length?ms[0].pts:0}
const dead=(G,c)=>c!==13&&G.b[c]===1;
const P={
  greedy:(G,p,ms)=>ms.length?{type:'play',m:bestBy(ms,m=>m.pts)}:null,
  // greedy, but keeps Jokers for 7s (or when nothing else)
  holdjk:(G,p,ms)=>{if(!ms.length)return null;const r=ms.filter(m=>m.c!==13||m.pts===7);return {type:'play',m:bestBy(r.length?r:ms,m=>m.pts)}},
  // points now minus the House's best reply
  deny:(G,p,ms)=>ms.length?{type:'play',m:bestBy(ms,m=>m.pts-reply(G,p,m))}:null,
  // greedy, and trades a dead card first whenever it can afford it
  tradeearly:(G,p,ms,fresh)=>{const c=G.h[p].findIndex(x=>dead(G,x)&&tradable(G,p,fresh,x));if(c>=0&&G.sc[p]>=1&&G.deck.length)return {type:'trade',c:G.h[p][c]};
    return ms.length?{type:'play',m:bestBy(ms,m=>m.pts)}:null},
};
P.capfirst=(G,p,ms)=>{if(!ms.length)return null;const c=ms.filter(m=>m.cap);return {type:'play',m:c.length?c[0]:bestBy(ms,m=>m.pts)}};
P.nocap=(G,p,ms)=>{if(!ms.length)return null;const c=ms.filter(m=>!m.cap);return {type:'play',m:bestBy(c.length?c:ms,m=>m.pts)}};
P.denyhold=(G,p,ms)=>{if(!ms.length)return null;const r=ms.filter(m=>m.c!==13||m.pts===7);return {type:'play',m:bestBy(r.length?r:ms,m=>m.pts-reply(G,p,m))}};
// deny + capture a Joker when the House's best reply is low anyway
P.lowfirst=(G,p,ms)=>ms.length?{type:'play',m:bestBy(ms,m=>-m.pts)}:null;
function solverPol(d,o2){const O=o2?{...OPT,...o2}:OPT;return (G,p,ms,fresh)=>{const st=view(G,p,fresh);E.PE.memo=new Map();
  const r=E.rootOptions(st,d,O);E.PE.memo=null;if(!r.length)return null;
  const best=Math.max(...r.map(o=>o.v)),top=r.filter(o=>o.v>=best-1e-9),o=pick(top);
  if(o.type==='play')return {type:'play',m:o.m};
  if(o.type==='trade'){let c=o.c;if(o.dead)c=G.h[p].find(x=>dead(G,x)&&tradable(G,p,fresh,x));return {type:'trade',c}}
  return null}}
// the in-game House as seen in logs: most points now, a rank card before a Joker on ties, never trades by choice
P.house=(G,p,ms)=>{if(!ms.length)return null;const top=Math.max(...ms.map(m=>m.pts)),t=ms.filter(m=>m.pts===top),nj=t.filter(m=>m.c!==13);return {type:'play',m:pick(nj.length?nj:t)}};
P.solver2g=solverPol(2,{greedy:true});P.solver3g=solverPol(3,{greedy:true});P.solver4g=solverPol(4,{greedy:true});
P.solver2L=solverPol(2,{leaf:'learned'});P.solver3L=solverPol(3,{leaf:'learned'});P.solver4L=solverPol(4,{leaf:'learned'});
P.solver2nt=solverPol(2,{tradeDepth:0});P.solver3nt=solverPol(3,{tradeDepth:0});
P.solver1=solverPol(1);P.solver2=solverPol(2);P.solver3=solverPol(3);P.solver4=solverPol(4);
// one turn; returns true if a card was played
function turn(G,p,pol){const fresh=[];
  for(let guard=0;guard<10;guard++){const ms=E.movesFor(G.b,cnt(G.h[p]),0);let a=pol(G,p,ms,fresh);
    if(!a&&!ms.length){ // stuck: trade a dead card if allowed, else trade all
      const i=G.h[p].findIndex(x=>tradable(G,p,fresh,x));
      if(G.sc[p]>=1&&G.deck.length&&i>=0)a={type:'trade',c:G.h[p][i]};
      else{if(G.deck.length){G.h[p].forEach(c=>G.disc[c]++);G.h[p]=[];while(G.h[p].length<4&&G.deck.length)G.h[p].push(G.deck.pop())}return false}}
    if(a.type==='trade'){const i=G.h[p].indexOf(a.c);if(i<0||!tradable(G,p,fresh,a.c)||G.sc[p]<1||!G.deck.length){a=ms.length?{type:'play',m:ms[0]}:null;if(!a)return false}
      else{G.h[p].splice(i,1);G.disc[a.c]++;G.sc[p]--;const n=G.deck.pop();G.h[p].push(n);fresh.push(n);continue}}
    const m=a.m;G.h[p].splice(G.h[p].indexOf(m.c),1);G.sc[p]+=m.pts;
    if(m.cap){G.h[p].push(13);G.b[m.s]=1}else{G.b[m.s]=m.c===13?2:1;if(G.deck.length)G.h[p].push(G.deck.pop())}
    return true}
  return false}
function game(pols,first){const deck=[];for(let r=0;r<13;r++)for(let k=0;k<4;k++)deck.push(r);for(let k=0;k<4;k++)deck.push(13);
  for(let i=deck.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
  const G={b:Array(13).fill(0),h:[[],[]],sc:[0,0],deck,disc:Array(14).fill(0)};
  for(let k=0;k<4;k++){G.h[0].push(deck.pop());G.h[1].push(deck.pop())}
  let p=first,t=0;while(!E.full(G.b)&&t++<300){turn(G,p,P[pols[p]]);p=1-p}
  return {sc:G.sc,done:E.full(G.b)}}
if(require.main!==module){module.exports={tradable,E,P,OPT,cnt,view,reply,dead,turn,game,bestBy,pick,setSeed,rnd:()=>rnd(),solverPol};return}
const n=+NG;let fw=0;let w=0,l=0,tie=0,un=0,diff=0;const t0=Date.now();
for(let g=0;g<n;g++){const first=g%2,r=game([PA,PB],first);if(!r.done)un++;const d=r.sc[0]-r.sc[1];diff+=d;if(d>0)w++;else if(d<0)l++;else tie++;if((first===0&&d>0)||(first===1&&d<0))fw++;else if(!d)fw+=.5}
console.log(`${PA} vs ${PB}: ${n} games, ${PA} wins ${(100*(w+tie/2)/n).toFixed(1)}% (W${w} L${l} T${tie}), avg lead ${(diff/n).toFixed(2)}, unfinished ${un}, ${((Date.now()-t0)/n).toFixed(0)} ms/game, first mover wins ${(100*fw/n).toFixed(1)}%`);
