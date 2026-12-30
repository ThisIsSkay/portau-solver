// Run with: node tests/run.js   (no dependencies)
const E=require('../js/engine.js'),F=require('./reference.js');
// SHARD=1/4: every 4th random position only, so that parts can run side by side (the other checks run in shard 0)
const [SH,OF]=(process.env.SHARD||'0/1').split('/').map(Number);let failed=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)failed++};
let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;const ri=n=>Math.floor(rnd()*n);
const Z=()=>Array(14).fill(0),sum=a=>a.reduce((x,y)=>x+y,0);
const baseOpt={jb:0,cap:0,greedy:false,obj:'points',tie:0.5,tc:1,recycle:false,allCost:0,tradeDepth:2};
// 1. Scoring rule on every possible board layout (2^13)
{let bad=0;const pts=(b,i)=>{let l=i-1,r=i+1;while(l>=0&&!b[l])l--;while(r<13&&!b[r])r++;if(l<0||r>12)return 2;return i-l===r-i?7:4};
 for(let m=0;m<8192;m++){const b=[];for(let i=0;i<13;i++)b.push((m>>i)&1);for(let i=0;i<13;i++)if(!b[i]&&E.slotPts(b,i)!==pts(b,i))bad++}
 ok(bad===0,'scoring matches the 2 / 4 / 7 rule on all 8192 layouts');
 ok(E.slotPts([1,0,1,0,0,0,0,0,0,0,0,0,0],1)===7&&E.slotPts([1,0,0,1,0,0,0,0,0,0,0,0,0],1)===4&&E.slotPts([1,0,0,0,0,0,0,0,0,0,0,0,0],5)===2,'spot checks');}
// Random positions: board, both hands, scores, deck, which of player 0's cards are still tradeable, trade limits.
function randState(filledMin,o){const b=Array(13).fill(0);const filled=filledMin+ri(3);const comp={copies:4,jokers:3+ri(4)};
  [...Array(13).keys()].sort(()=>rnd()-.5).slice(0,filled).forEach(i=>b[i]=rnd()<.15?2:1);
  const used=Z();for(let i=0;i<13;i++){if(b[i]===1)used[i]++;if(b[i]===2)used[13]++}
  if(used[13]>comp.jokers)comp.jokers=used[13];
  const h=[Z(),Z()],lim=c=>c===13?comp.jokers:comp.copies;
  for(const p of [0,1]){let n=p===1&&rnd()<.3?3:4;while(n){const c=ri(14);if(used[c]>=lim(c))continue;used[c]++;h[p][c]++;n--}}
  const disc=Z();if(rnd()<.5)for(let k=0;k<3;k++){const c=ri(14);if(used[c]<lim(c)){used[c]++;disc[c]++}}
  const el=h[0].slice();if(rnd()<.5){const c=el.findIndex(x=>x>0);el[c]--}    // one card was drawn this turn
  return {b,h,sc:[ri(4)?ri(12):0,ri(12)],pd:[0,sum(h[1])<4?1:0],dk:E.deckFrom(b,h[0],h[1],comp,o.recycle?null:disc),
    dn:rnd()<.25?1+ri(4):Infinity,passes:ri(3)===0?1:0,el,tl:[rnd()<.6?Infinity:ri(3),rnd()<.6?Infinity:ri(3)]}}
// 2. Every root option (plays, single trades, end turn, Trade All) against brute force
{let n=0,bad=0,worst=[0,0],tdBad=0,kinds={};
 for(let it=0;it<90;it++){
  const o={...baseOpt,obj:it%3===0?'win':'points',jb:it%4===1?3:0,tie:it%2?0.5:0,cap:(it>>1)%2,tc:it%5===4?2:1,
           recycle:it%7===3,allCost:it%6===5?1:0,greedy:it%9===0,tradeDepth:1+it%2};
  const st=randState(9,o),d=o.tradeDepth===2?1:2;
  // a side with no play trades until a card fits: at depth 2 at most 2 trades a side keep the brute force quick
  // (longer runs of trades are checked at depth 1 here and on their own below)
  if(d===2)st.tl=st.tl.map(x=>Math.min(x,2));
  if(it%OF!==SH)continue;
  const got=E.rootOptions(st,d,o),ref=F.rootOptions(structuredClone(st),d,o);
  if(ref.tdMismatch)tdBad++;
  const gk=new Set(got.map(x=>x.key)),rk=new Set(Object.keys(ref).filter(k=>k!=='tdMismatch'));
  if(gk.size!==rk.size||[...gk].some(k=>!rk.has(k))){bad++;console.log('  option sets differ',[...gk],[...rk]);continue}
  const exact=o.obj==='points'&&o.jb===0,tol=exact?1e-9:o.obj==='win'?0.01:0.05;
  for(const g of got){const e=Math.abs(g.v-ref[g.key]);n++;kinds[g.type]=(kinds[g.type]||0)+1;
    worst[exact?0:1]=Math.max(worst[exact?0:1],e);if(e>tol){bad++;console.log('  ',it,g.key,g.v,ref[g.key])}}}
 ok(bad===0,`${n} option values match brute force (${Object.entries(kinds).map(([k,v])=>v+' '+k).join(', ')}); largest gap exact ${worst[0].toExponential(1)}, with Joker credit / win leaf ${worst[1].toExponential(1)}`);
 ok(tdBad===0,'trading any dead card is worth the same, so one stands for all');}
if(SH){console.log(failed?'check(s) failed':'shard ok');process.exit(failed?1:0)}
// 3. Trading rules
{const b=[1,1,1,0,0,0,1,0,1,0,0,1,0],h0=Z(),h1=Z();h0[0]=1;h0[3]=1;h0[4]=1;h0[13]=1;h1[5]=2;h1[7]=2;
 const mk=x=>({b,h:[h0,h1],sc:[3,3],pd:[0,0],dk:E.deckFrom(b,h0,h1),dn:Infinity,passes:0,tl:[Infinity,Infinity],...x});
 const tr=(st,o)=>E.rootOptions(st,1,{...baseOpt,...o}).filter(x=>x.type==='trade');
 ok(tr(mk({}),{}).length>0,'trading is offered while a play is available');
 ok(tr(mk({sc:[0,3]}),{}).length===0,'no single trade at 0 points');
 ok(tr(mk({sc:[1,3]}),{tc:2}).length===0&&tr(mk({sc:[2,3]}),{tc:2}).length>0,'a trade may not push the score below 0');
 {const el=h0.slice();el[3]=0;const t=tr(mk({el}),{});const pl=E.rootOptions(mk({el}),1,baseOpt).filter(x=>x.type==='play');
  ok(!t.some(x=>x.c===3)&&pl.some(x=>x.m.c===3),'a card drawn this turn can be played but not traded');}
 ok(tr(mk({tl:[0,Infinity]}),{}).length===0,'no trades once the match limit is used up');
 {const all=E.rootOptions(mk({}),1,baseOpt);ok(!all.some(x=>x.type==='end'||x.type==='all'),'end turn and Trade All only when there is no play');}
 // with no play you must trade while you can (confirmed in game): the turn can be ended only when no trade is possible
 {const sb=[1,1,1,1,1,0,0,0,0,0,0,0,1],sh=Z();sh[1]=1;sh[2]=1;sh[3]=1;sh[4]=1;
  const st=x=>({b:sb,h:[sh,h1],sc:[3,3],pd:[0,0],dk:E.deckFrom(sb,sh,h1),dn:Infinity,passes:0,tl:[Infinity,Infinity],...x});
  const ty=(x,o)=>E.rootOptions(st(x),1,{...baseOpt,...o}).map(r=>r.type).sort().join(','),
        keys=(x,o)=>E.optionKeys(st(x),{...baseOpt,...o}).sort().join(',');
  ok(ty({},{})==='all,trade'&&ty({},{tradeDepth:0})==='all,trade','with no play and a trade possible, "end turn" is not offered (trading is, whatever the trade look-ahead)');
  const el0=Z();el0[1]=1;
  const cases=[['0 points',{sc:[0,3]}],['every card drawn this turn',{el:Z()}],['no trades left',{tl:[0,Infinity]}],['deck empty',{dn:0}]];
  ok(cases.every(([n,x])=>ty(x,{})===(n==='deck empty'?'end':'all')&&ty(x,{allCost:9})==='end')&&ty({el:el0},{})==='all,trade',
     'no single trade possible ('+cases.map(c=>c[0]).join(', ')+'): Trade All is left, and "end turn" only when that is not possible either');
  ok([{},{sc:[0,3]},{el:Z()},{dn:0},{pd:[0,1]},{pd:[0,1],dn:1}].every(x=>keys(x,{})===E.rootOptions(st(x),1,baseOpt).map(r=>r.key).sort().join(',')),
     'the option list the page asks for first matches the options valued, also before the House\'s owed draw');}
 {let neg=0;const chk=(st,p)=>{if(st.sc[p]<0)neg++};
  for(let i=0;i<300;i++){const o={...baseOpt,tc:1+ri(2)},st=randState(6,o);for(const p of [0,1])if(E.canTrade(st,p,o))chk(E.discard(st,p,st.h[p].findIndex(x=>x>0),o),p)}
  ok(neg===0,'no trade ever leaves a negative score (300 random positions)');}
 {const bb=Array(13).fill(0);bb[0]=1;bb[12]=1;const hh=Z();hh[1]=1;hh[2]=1;hh[3]=1;hh[4]=1;
  const st={b:bb,h:[hh,Z()],sc:[0,0],pd:[0,0],dk:E.deckFrom(bb,hh,Z()),dn:Infinity,passes:0};
  const stuckSt={...st,b:[1,1,1,1,1,0,0,0,0,0,0,0,1]},
        has=(o,c)=>E.rootOptions(stuckSt,1,{...baseOpt,...o}).some(x=>x.type==='all')===c;
  ok(has({allCost:0},true)&&has({allCost:1},false),'Trade All follows its cost setting (unverified rule)');}}
// 4. Deck make-up is a setting, not assumed
{const b=Array(13).fill(0);b[4]=2;const h0=Z(),h1=Z();h0[13]=3;h1[13]=1;const disc=Z();disc[13]=1;disc[2]=2;
 const d6=E.deckFrom(b,h0,h1,{copies:4,jokers:6}),d6x=E.deckFrom(b,h0,h1,{copies:4,jokers:6},disc);
 ok(d6[13]===1&&d6x[13]===0&&d6x[2]===2&&d6[2]===4,'Joker count and copies per rank come from settings; discards that leave the game are removed');}
// 5. Win objective
{const s={b:Array(13).fill(1),h:[Z(),Z()],sc:[5,5],pd:[0,0],dk:Z(),dn:0,passes:0};
 ok(E.term(s,{obj:'win',tie:0.5})===0.5&&E.term({...s,sc:[6,5]},{obj:'win',tie:0})===1&&E.term({...s,sc:[4,5]},{obj:'win',tie:0.5})===0,'final win / tie / loss');
 const b=Array(13).fill(0);b[0]=1;b[6]=1;let mono=true,prev=-1;
 for(let D=-20;D<=20;D++){const v=E.leaf({...s,b,sc:[10+D,10],dk:E.deckFrom(b,Z(),Z())},0,{obj:'win',tie:0.5,jb:3});if(v<prev)mono=false;prev=v}
 ok(mono&&prev>0.9,'win chance rises with the lead');}
// 5b. Learned leaf: a chance in 0..1, rising with the lead at every number of empty slots, same answer from either side
{let mono=true,range=true,sym=true;const L={obj:'win',tie:0.5,jb:3,leaf:'learned'};
 for(let e=1;e<=13;e++){const b=Array(13).fill(1);for(let i=0;i<e;i++)b[(i*5)%13]=0;
  const h=[Z(),Z()];h[0][3]=1;h[0][13]=1;h[1][8]=2;let prev=-1;
  for(let D=-20;D<=20;D++){const st={b,h,sc:[20+D,20],pd:[0,0],dk:E.deckFrom(b,h[0],h[1]),dn:Infinity,passes:0};
   const v0=E.leaf(st,0,L),v1=E.leaf(st,1,L);if(v0<prev-1e-12)mono=false;prev=v0;if(!(v0>=0&&v0<=1))range=false;
   const sw={...st,h:[h[1],h[0]],sc:[20,20+D]};if(Math.abs(E.leaf(sw,1,L)-(1-v0))>1e-9)sym=false}}
 ok(mono&&range&&sym,'learned win chance: 0..1, rises with the lead, same from either side')}
// inside the look-ahead a side that trades into a playable card must play it (a turn ends without a play only when
// there is none), and the last card left cannot be drawn twice when the deck size is unknown
// (Trade All priced out of reach here, so only single trades are in play)
{const C=(...a)=>Array.from({length:14},(_,i)=>a.filter(x=>x===i).length),o={tc:1,jb:3,cap:0,obj:'points',tradeDepth:2,allCost:99};
 const r=E.rootOptions({b:[...'0111100111111'].map(Number),h:[C(0,1,2,5),C(3,4,7,8)],dk:C(0,6),dn:2,sc:[10,12],pd:[0,0],passes:0,tl:[0,1]},4,o);
 const v=k=>r.find(x=>x.key===k).v;
 // (A at A: when you then draw the 7, the House with no play must still pay for a trade that can only draw the dead A)
 ok(v('p0_0')===4.5&&v('p5_5')===3,'after trading into a playable card, the House must play it (A at A +4.5 beats 6 at 6 +3)');
 const b=[...'0111110111111'].map(Number),h=[C(0,1,2,3),C(4,5,7,8)],dk=E.deckFrom(b,...h,{copies:2,jokers:0},C(0,6,9,10,11,12));
 const vs=[Infinity,1].map(dn=>E.rootOptions({b,h,dk,dn,sc:[12,12],pd:[0,0],passes:0,tl:[0,1]},2,o)[0].v);
 ok(vs[0]===2&&vs[1]===2,'the last unseen card is drawn once, deck size known or not ('+vs.join(', ')+')')}
// with no play a side keeps trading inside the look-ahead too: long runs of trades against brute force
{const C=(...a)=>Array.from({length:14},(_,i)=>a.filter(x=>x===i).length);let bad=0,n=0;const gaps=[];
 const cmp=(st,d,o,name)=>{const got=E.rootOptions(st,d,o),ref=F.rootOptions(structuredClone(st),d,o);
   for(const g of got){n++;const e=Math.abs(g.v-ref[g.key]);if(!(e<1e-9)){bad++;gaps.push(name+' '+g.key+' '+g.v+' vs '+ref[g.key])}}
   if(got.length!==Object.keys(ref).length){bad++;gaps.push(name+' option sets differ')}};
 const b=[...'1111101101111'].map(Number);   // empty: 6 (index 5), 9 (index 8)
 for(const greedy of [false,true]){const o={...baseOpt,greedy};
  // you hold one play and can't trade (0 points); the House then has no play and 9 points: it trades up to 4 times
  cmp({b,h:[C(5,0,1,2),C(0,1,2,3)],sc:[0,9],pd:[0,0],dk:E.deckFrom(b,C(5,0,1,2),C(0,1,2,3)),dn:Infinity,passes:0,tl:[Infinity,Infinity]},2,o,'House'+(greedy?' greedy':''));
  // the same three turns deep: your next turn may be stuck too (you score with the play, so you can trade then)
  // (at most 2 trades for you and 1 for the House keep the brute force quick)
  cmp({b,h:[C(5,0,1,2),C(0,1,2,3)],sc:[0,3],pd:[0,0],dk:E.deckFrom(b,C(5,0,1,2),C(0,1,2,3)),dn:Infinity,passes:0,tl:[2,1]},3,o,'3 turns'+(greedy?' greedy':''))}
 // you have no play: you trade until a card fits, up to 4 times; deck size known and the last cards drawn (the House
 // has 0 points, so it can't trade, which keeps the brute force quick)
 for(const dn of [Infinity,3,1]){const h0=C(0,1,2,3),h1=C(4,6,7,10);
  cmp({b,h:[h0,h1],sc:[6,0],pd:[0,0],dk:E.deckFrom(b,h0,h1),dn,passes:0,tl:[Infinity,Infinity]},2,baseOpt,'you, deck '+dn)}
 ok(bad===0,`${n} option values with long runs of forced trades match brute force`+(bad?': '+gaps.slice(0,4).join('; '):''))}
// inside the look-ahead a side with no play may also use Trade All & End Turn at the start of its turn (official rule):
// against brute force, and it matters (the House's chances rise when it is free)
{const C=(...a)=>Array.from({length:14},(_,i)=>a.filter(x=>x===i).length),b=[...'1111101101111'].map(Number);
 const st={b,h:[C(5,0,1,2),C(0,1,2,3)],sc:[0,0],pd:[0,0],dk:E.deckFrom(b,C(5,0,1,2),C(0,1,2,3)),dn:Infinity,passes:0,tl:[Infinity,Infinity]};
 const O={...baseOpt,jb:3},v=o=>E.rootOptions(st,2,{...O,...o})[0].v,r=F.rootOptions(structuredClone(st),2,O).p5_5;   // Jokers it draws count
 ok(Math.abs(v({})-r)<1e-9&&v({})<v({allCost:99}),`a House with no play may Trade All at the start of its turn (${v({}).toFixed(3)} vs ${v({allCost:99}).toFixed(3)} without)`)}
// what the rule changes: a forced trade can only help when a card might fit, and can't be skipped when it would hurt
{const C=(...a)=>Array.from({length:14},(_,i)=>a.filter(x=>x===i).length),b=[...'1111111111110'].map(Number);
 // one empty slot (K), you hold four dead cards at 1 point and the House holds a K: the House wins the race to the last slot
 // unless your trade draws one of the K / Jokers left; you can't decline the trade, so its value is the only option
 const h0=C(0,1,2,3),h1=C(12,4,5,6),st={b,h:[h0,h1],sc:[1,3],pd:[0,0],dk:E.deckFrom(b,h0,h1),dn:Infinity,passes:0,tl:[Infinity,Infinity]};
 const r=E.rootOptions(st,3,{...baseOpt,obj:'win',tie:0.5});
 ok(r.length===2&&r.some(x=>x.key==='td')&&r.some(x=>x.key==='all')&&!r.some(x=>x.key==='end'),'stuck with 1 point: the trade (or Trade All) is all you can do')}
console.log(failed?`\n${failed} check(s) failed`:'\nall checks passed');process.exit(failed?1:0);
