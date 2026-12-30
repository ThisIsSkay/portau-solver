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
// playable hand (confirmed); with a play you must play, and with no play you must trade, one card at a time (each card
// held at the start of the turn once), until a draw fits (which you must then play), or use Trade All & End Turn, also
// after single trades (confirmed); the turn passes with the same hand only when neither is possible. Configurable (the defaults follow the published rules; other values are other versions
// of the game): allCost (Trade All & End Turn), recycle (discards go back into the deck), match trade limit (tl), cap
// (points for a card onto a Joker), deck make-up (deckFrom).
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
  let el=st.el;if(p===0&&el){el=el.slice();el[c]--}
  return {...st,h,sc,tl,dk,dn,el}}
function canTradeAll(st,p,opt){return deckTot(st)>0&&st.sc[p]>=(opt.allCost||0)}
// ---- values ----
function Phi(z){const t=1/(1+0.2316419*Math.abs(z)),d=0.3989422804*Math.exp(-z*z/2);
  const q=d*t*(0.31938153+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return z>0?1-q:q}
function term(st,opt){const D=st.sc[0]-st.sc[1];return opt.obj==='win'?(D>0?1:D<0?0:opt.tie):D}
// Learned leaf (opt.leaf==='learned'): chance that the side to move wins, by logistic weights per number of empty slots
// (1..13), fitted by tests/leaf-fit.py on positions from 80,000 self-played matches
// (tests/leaf-data.js); more lead and being able to trade are kept from counting against a side. Features per side: Jokers held
// (plus the chance an owed draw is a Joker), dead cards, extra copies of a rank, live ranks, captures available,
// best points now, 7-slots it can fill, can trade (score >= 1); then owed draws; then a constant.
const LW=[null,
  [0.4577,-0.1395,-0.0175,-0.1283,-0.2452,0.4024,0.463,-0.0029,0,-0.0453,0.1355,0.1545,-0.0583,0.2048,-0.2622,1.2269,-0.1956,0,0,-0.1558],
  [0.3787,0.189,-0.0669,-0.1665,0.1111,0.0331,0.1316,0.7633,0,-0.4625,0.2296,0.3441,-0.0445,0.1349,-0.1204,0.2157,-0.0334,0,0,0.0167],
  [0.3074,0.2915,-0.2603,-0.4004,0.0232,-0.2532,0.1037,0.4972,0.5496,-0.5652,0.1951,0.2201,-0.196,0.3191,0.018,-0.1796,0,0,0,-0.0865],
  [0.2778,0.3831,-0.1341,-0.1979,0.1026,-0.1051,0.1041,0.3572,0,-0.576,0.3362,0.3981,-0.0046,0.2974,0.0032,-0.1137,-0.5457,0,0,0.0384],
  [0.2502,0.3459,-0.2994,-0.2967,-0.0531,-0.234,0.0756,0.3174,0.7736,-0.6333,0.2029,0.2175,-0.0904,0.2025,-0.0043,-0.114,-0.0342,0,0,-0.0758],
  [0.2367,0.391,-0.1849,-0.2241,0.0221,-0.0752,0.1181,0.1988,0.5719,-0.6145,0.2852,0.3002,0.0332,0.2476,-0.0042,-0.1102,-0.8572,0,0,0.001],
  [0.2243,0.4714,-0.155,-0.1617,0.0392,-0.1644,0.1028,0.157,0.2289,-0.5217,0.3096,0.3194,0.0865,0.1176,-0.0214,-0.0969,-0.6992,0,0,0.0485],
  [0.2079,0.4297,-0.1601,-0.1516,0.0446,-0.0217,0.1239,0.1007,0,-0.5438,0.288,0.2991,0.1194,0.1401,-0.0218,-0.0469,-0.2542,0,0,0.0407],
  [0.2081,0.3975,-0.179,-0.1311,-0.0064,-0.0238,0.1273,0.0809,0,-0.5216,0.2689,0.2554,0.0784,0.0137,-0.0326,-0.0627,0,0,0,0.0203],
  [0.2122,0.3878,-0.2622,-0.1988,-0.0015,0.3248,0.1768,-0.1207,0,-0.5692,0.2243,0.1973,0.073,0.1742,-0.0712,0.0991,0,0,0,-0.0187],
  [0.15,0.3908,-0.267,-0.2165,-0.0506,0.1787,0.174,-0.1204,0,-0.5792,0.2346,0.1933,0.008,0.2098,-0.0792,0.1663,0,0,0,-0.0358],
  [0.15,0.5248,-0.2853,-0.2444,-0.0409,0,-0.0229,0,0,-0.5679,0.2753,0.2041,0.0428,0,-0.0229,0,-0.0114,0,0,-0.0114],
  [0.15,0.4917,0,-0.3082,-0.1259,0,0.0288,0,0,-0.4463,0,0.3566,0.1473,0,0.0288,0,0,0,0,0.0144]];
const LP=new Float64Array(13);
// one side's features, added into z with weights w from offset o
function sideZ(b,h,sc,jx,w,o){let dead=0,dup=0,lv=0,cap=0,best=0,n7=0;const jk=h[J]+jx;
  for(let r=0;r<13;r++){const c=h[r];if(!c)continue;if(b[r]===1)dead+=c;else{lv++;dup+=c-1;if(b[r]===2)cap++}}
  for(let i=0;i<13;i++){const q=LP[i];if(!q||!(h[i]||h[J]))continue;if(q>best)best=q;if(q===7)n7++}
  return w[o]*jk+w[o+1]*dead+w[o+2]*dup+w[o+3]*lv+w[o+4]*cap+w[o+5]*best+w[o+6]*n7+(sc>=1?w[o+7]:0)}
function leafL(st,p){const b=st.b,tot=deckTot(st),pj=tot?st.dk[J]/tot:0,A=p,B=1-p,w=LW[empties(b)];
  // points each empty slot would score now (0 = filled)
  let L=-1;for(let i=0;i<13;i++){if(b[i]){L=i;LP[i]=0;continue}let R=-1;for(let k=i+1;k<13;k++)if(b[k]){R=k;break}
    LP[i]=L<0||R<0?2:(i-L)===(R-i)?7:4}
  const z=w[0]*(st.sc[A]-st.sc[B])+sideZ(b,st.h[A],st.sc[A],st.pd[A]*pj,w,1)+sideZ(b,st.h[B],st.sc[B],st.pd[B]*pj,w,9)+w[17]*st.pd[A]+w[18]*st.pd[B]+w[19];
  const v=1/(1+Math.exp(-z));return p===0?v:1-v}
function leaf(st,p,opt){if(opt.leaf==='learned'&&opt.obj==='win'&&opt.tie===0.5)return leafL(st,p);let j0=st.h[0][J],j1=st.h[1][J];const tot=deckTot(st);
  if(tot){const pj=st.dk[J]/tot;j0+=st.pd[0]*pj;j1+=st.pd[1]*pj}   // owed draws that were never resolved
  const x=st.sc[0]-st.sc[1]+opt.jb*(j0-j1);
  if(opt.obj!=='win')return x;
  const E=empties(st.b),z=x+(p===0?1:-1)*CAL.mu[E],s=CAL.sd[E];
  const lo=Phi((z-0.5)/s),hi=Phi((z+0.5)/s);return lo+opt.tie*(hi-lo)}   // P(final lead >= 1) + tie share
// Exact values (full window) are cached for the length of one root analysis: trades reach the same positions
// by many routes (trade a then b, or b then a; different draws that leave the same hand).
const keyOf=(st,p,d)=>st.b.join('')+'|'+st.h[0].join(',')+'|'+st.h[1].join(',')+'|'+st.sc+'|'+st.pd+'|'+st.dk.join(',')+'|'+st.dn+'|'+st.passes+'|'+(st.tl||'')+'|'+p+d;
function val(st,p,d,a,b,opt){
  if((++PE.nodes&1023)===0&&Date.now()>PE.deadline)throw 'budget';
  if(full(st.b))return term(st,opt);            // game over only when all 13 slots are full (confirmed)
  if(d===0)return leaf(st,p,opt);
  if(a===-Infinity&&b===Infinity&&PE.memo&&d>=2){const k=keyOf(st,p,d);let v=PE.memo.get(k);
    if(v===undefined){v=val0(st,p,d,a,b,opt);if(PE.memo.size>1500000)PE.memo.clear();PE.memo.set(k,v)}return v}
  return val0(st,p,d,a,b,opt)}
function val0(st,p,d,a,b,opt){
  // Resolve owed draws, oldest first: a draw the mover still owes is older than the one the other side
  // owes from the play it just made. Every draw happens before the next move, since hands are face up.
  // A draw for someone who never moves again inside the look-ahead only matters through the Joker credit,
  // so it is left to leaf() as an expectation unless the deck is nearly out.
  for(const q of [p,1-p]){if(!st.pd[q])continue;
    const tot=deckTot(st);
    if(!tot){const pd=st.pd.slice();pd[q]=0;st={...st,pd};continue}
    // (dn is Infinity when the deck size is unknown: count the cards left). Only when the mover will play: a side with
    // no play trades from the deck, which no longer holds the card the other side drew first
    if(q!==p&&d<2&&Math.min(tot,st.dn)>=3&&movesFor(st.b,st.h[p],opt.cap).length)continue;
    let ev=0;for(const [t,c] of outcomes(st))ev+=c/tot*val(drawOne(st,q,t),p,d,-Infinity,Infinity,opt);
    return ev}
  const ms=movesFor(st.b,st.h[p],opt.cap);
  if(!ms.length)return stuck(st,p,d,a,b,opt);
  if(p===1&&opt.greedy)return val(apply(st,1,ms[0]),0,d-1,a,b,opt);      // greedy House: most points now
  if(p===0){let v=-Infinity;for(const m of ms){v=Math.max(v,val(apply(st,0,m),1,d-1,a,b,opt));if(v>a)a=v;if(a>=b)break}return v}
  let v=Infinity;for(const m of ms){v=Math.min(v,val(apply(st,1,m),0,d-1,a,b,opt));if(v<b)b=v;if(a>=b)break}return v}
// Inside the look-ahead a side with no play trades one card at a time, each card it held at the start of the turn once
// (left: how many of them it still holds), until a draw fits, which it must then play (the greedy House plays its
// highest-scoring one). At any point with still no play it may use Trade All & End Turn instead, also after single trades
// (confirmed from a logged match: the button lit after one trade, and used for free after four). Its turn passes with the
// same hand only when it can do neither. With no play every card in hand is dead, so which one it trades does not matter.
// Trade All is weighed only while few kinds of card are left to draw (late in the match, where stuck turns really
// happen), and its new hand is judged where the look-ahead stops: weighing every new hand at every stuck position, or
// searching each deeper, made the search many times slower for the same results in self-play.
const ALL_KINDS=7;
function stuck(st,p,d,a,b,opt){let left=0;for(const x of st.h[p])left+=x;return stuckTrades(st,p,d,a,b,opt,left)}
function stuckTrades(st,p,d,a,b,opt,left){const pick=p===0?Math.max:Math.min;let v;
  const s1=left>0&&canTrade(st,p,opt)?discard(st,p,st.h[p].findIndex(x=>x>0),opt):null,tot=s1?deckTot(s1):0;
  if(tot){v=0;for(const [t,n] of outcomes(s1)){const s2=take(s1,p,t),ms=movesFor(s2.b,s2.h[p],opt.cap);let w;
    if(!ms.length)w=stuckTrades(s2,p,d,-Infinity,Infinity,opt,left-1);        // still no play: trade again
    else if(p===1&&opt.greedy)w=val(apply(s2,1,ms[0]),0,d-1,-Infinity,Infinity,opt);
    else{w=p===0?-Infinity:Infinity;for(const m of ms)w=pick(w,val(apply(s2,p,m),1-p,d-1,-Infinity,Infinity,opt))}
    v+=n/tot*w}}
  if(canTradeAll(st,p,opt)&&outcomes(st).length<=ALL_KINDS){
    let w;const k=PE.memo&&keyOf(st,p,'A');if(k)w=PE.memo.get(k);
    if(w===undefined){w=allValueP(st,p,1,opt,true).v;if(k)PE.memo.set(k,w)}
    return v===undefined?w:pick(v,w)}
  return v===undefined?val({...st,passes:st.passes+1},1-p,d-1,a,b,opt):v}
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
// Value of one single trade of card c: average over the draw of the best thing to do next, this same turn. The card
// drawn can't be traded this turn: el (the cards that may still be traded) starts as the whole hand if not given.
function tradeValue(st,c,d,level,opt){const s1=discard(st.el?st:{...st,el:st.h[0].slice()},0,c,opt),tot=deckTot(s1);let v=0,hit=0;
  for(const [t,n] of outcomes(s1)){const s2=take(s1,0,t);
    if(live(s2.b,t))hit+=n/tot;
    v+=n/tot*bestNext(s2,d,level+1,opt)}
  return {v,hit}}
// Best value of player 0's next step after a trade this turn. With a play it must play (only the maximum is needed, so
// later plays are searched with the best value so far as a bound); trading again by choice is not
// weighed here: the page re-solves after every real trade. With no play it trades again while it may (each card held at
// the start of the turn once; every card is dead then, so there is one choice) or uses Trade All & End Turn (its new hand
// judged where the look-ahead stops). The turn passes with the same hand only when it can do neither.
function bestNext(st,d,level,opt){const ms=movesFor(st.b,st.h[0],opt.cap);
  if(ms.length){let a=-Infinity;for(const m of ms)a=Math.max(a,val(apply(st,0,m),1,d-1,a,Infinity,opt));return a}
  const tc=canTrade(st,0,opt)?tradeChoices(st):[],all=canTradeAll(st,0,opt)?allValueP(st,0,1,opt,true).v:-Infinity;
  if(tc.length)return Math.max(all,tradeValue(st,tc[0],d,level,opt).v);
  if(all>-Infinity)return all;
  return val({...st,passes:st.passes+1,el:undefined},1,d-1,-Infinity,Infinity,opt)}
// Trade All & End Turn: every card in hand is replaced (exact odds over the new hand), the turn ends.
function allValue(st,d,opt){return allValueP(st,0,d,opt)}
function allValueP(st,p,d,opt,noHit){
  let s=st;const hand=st.h[p];
  if(opt.recycle){const dk=st.dk.map((c,i)=>c+hand[i]);s={...st,dk,dn:Number.isFinite(st.dn)?st.dn+hand.reduce((a,c)=>a+c,0):st.dn}}
  const tot=deckTot(s),n=Math.min(4,tot,s.dn),oc=outcomes(s),cnt=oc.map(x=>x[1]);
  const C=(a,b)=>{if(b<0||b>a)return 0;let r=1;for(let i=0;i<b;i++)r=r*(a-i)/(i+1);return r};
  const all=C(tot,n);let v=0,hit=0;const pick=Array(oc.length).fill(0);const sc=st.sc.slice();sc[p]-=opt.allCost||0;
  const rec=(i,left)=>{if(i===oc.length){if(left)return;let pr=1;for(let j=0;j<oc.length;j++)pr*=C(cnt[j],pick[j]);pr/=all;
      const h=Array(14).fill(0),dk=s.dk.slice();
      oc.forEach(([t],j)=>{let x=pick[j];if(t<13&&s.b[t]===1){for(let r=0;r<13&&x;r++)if(s.b[r]===1){const y=Math.min(x,dk[r]);dk[r]-=y;h[r]+=y;x-=y}}else{h[t]+=x;dk[t]-=x}});
      if(!noHit&&movesFor(s.b,h,opt.cap).length)hit+=pr;
      const hh=p?[s.h[0],h]:[h,s.h[1]],pd=s.pd.slice();pd[p]=0;
      v+=pr*V({...s,h:hh,dk,sc,dn:s.dn-n,pd,passes:0,el:undefined},1-p,d-1,opt);return}
    for(let x=0;x<=Math.min(left,cnt[i]);x++){pick[i]=x;rec(i+1,left-x)}pick[i]=0};
  rec(0,n);return {v,hit}}
// All options for player 0 at this point of its turn. level = single trades already made inside the search;
// opt.tradeDepth caps trades made by choice (the user's real trades are not counted: the page re-solves after each one).
// With no play, trading is not a choice: it must trade while it may, and ending the turn is an option only when it
// can't (no points, no trades left, nothing it held at the start of the turn left to trade, or no card to draw) and
// Trade All & End Turn is not possible either (no card to draw, or a cost it can't pay).
// only: optional Set of option keys to evaluate (the page deepens only options still close to the best).
function optionKeys(st,opt){
  // as rootOptions0, after the House's owed draw: which options there are does not depend on the card it draws
  if(st.pd[1]&&deckTot(st))return optionKeys(drawOne(st,1,outcomes(st)[0][0]),opt);
  const ms=movesFor(st.b,st.h[0],opt.cap),k=ms.map(m=>'p'+m.c+'_'+m.s),tc=canTrade(st,0,opt)?tradeChoices(st):[],forced=!ms.length&&tc.length>0;
  if(opt.tradeDepth>0||forced)for(const c of tc)k.push('t'+(live(st.b,c)?c:'d'));
  if(!ms.length){const all=canTradeAll(st,0,opt);if(all)k.push('all');else if(!forced)k.push('end')}return k}
function turnOptions(st,d,level,opt,only){const out=[],ms=movesFor(st.b,st.h[0],opt.cap),want=k=>!only||only.has(k);
  for(const m of ms){const key='p'+m.c+'_'+m.s;if(want(key))out.push({type:'play',key,m,v:V(apply(st,0,m),1,d-1,opt)})}
  const tc=canTrade(st,0,opt)?tradeChoices(st):[],forced=!ms.length&&tc.length>0;
  if(level<opt.tradeDepth||forced)for(const c of tc){const key='t'+(live(st.b,c)?c:'d');
    if(want(key))out.push({type:'trade',key,c,dead:!live(st.b,c),...tradeValue(st,c,d,level,opt)})}
  if(!ms.length){if(!forced&&!canTradeAll(st,0,opt)&&want('end'))out.push({type:'end',key:'end',v:V({...st,passes:st.passes+1,el:undefined},1,d-1,opt)});
    if(want('all')&&canTradeAll(st,0,opt))out.push({type:'all',key:'all',...allValue(st,d,opt)})}
  return out}
// Root entry. A draw the other side still owes happened before this turn: average over it first.
function rootOptions(st,d,opt,only){const fresh=!PE.memo;if(fresh)PE.memo=new Map();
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
function solve(st,opt,depths,margin,budget){const t0=Date.now(),byKey=new Map();let active=null,used=0;
  try{for(const d of depths){PE.deadline=used?t0+budget:Infinity;PE.nodes=0;
      let r;try{r=rootOptions(st,d,opt,active)}catch(e){if(e!=='budget')throw e;break}
      for(const o of r)byKey.set(o.key,{...o,depth:d});used=d;
      const best=Math.max(...r.map(o=>o.v));active=new Set(r.filter(o=>o.type==='play'||o.v>=best-margin).map(o=>o.key))}}
  finally{PE.deadline=Infinity}
  return {res:[...byKey.values()],used}}
// Kept for callers that only want plays.
function rootMoves(st,d,opt){return movesFor(st.b,st.h[0],opt.cap).map(m=>({m,v:V(apply(st,0,m),1,d-1,opt)}))}
if(typeof module!=='undefined')module.exports={J,PE,CAL,LW,optionKeys,solve,slotPts,movesFor,apply,val,V,deckFrom,rootMoves,rootOptions,turnOptions,
  outcomes,leaf,term,full,empties,canTrade,canTradeAll,discard,take,drawOne,tradeChoices,deckTot,Phi};
