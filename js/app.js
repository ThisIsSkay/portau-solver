{
const R=['A','2','3','4','5','6','7','8','9','10','J','Q','K','Joker'];
const KEY='portau_state_v1',BUDGET=2500;   // ms for deeper look-ahead after the first answer
// fr: cards drawn this turn by trading (per player; can be played, not traded). pf/pfN: the next pfN cards added to
// hand pf are such cards. tl: single trades left this match per player (null = no limit). disc: discarded cards.
const DEF={b:[0,0,1,0,0,0,1,0,0,2,0,1,0],h:[[0,4,8,13],[1,5,9,12]],sc:[9,7],turn:0,tc:1,dp:6,dpv:2,hm:'best',cap:0,dn:null,ps:0,
  fr:[[],[]],pf:-1,pfN:0,tl:[null,null],disc:Array(14).fill(0),ob:'win',ac:0,rc:0,cr:4,cj:4};
const okHand=a=>Array.isArray(a)&&a.length<=4&&a.every(r=>Number.isInteger(r)&&r>=0&&r<14);
const valid=x=>x&&Array.isArray(x.b)&&x.b.length===13&&x.b.every(v=>v===0||v===1||v===2)&&Array.isArray(x.h)&&x.h.length===2&&x.h.every(okHand)&&Array.isArray(x.sc)&&x.sc.length===2;
let S=null,hist=[],lastRes=[],lastPos='',token=0,logSrc=null,logMeta=null,TS=null;   // logSrc/logMeta: where the next change came from (for js/log.js)
let unread=null;   // cards the last scan could not read, per side, with the hands it left (stale once the hands change)
const unreadN=p=>unread&&unread.h[p]===S.h[p].join()?unread.n[p]:0;
// a saved position is checked field by field: a value it cannot hold (an older version's save, or one edited by hand)
// is replaced by the default rather than breaking the page
const intIn=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)?Math.min(hi,Math.max(lo,Math.round(v))):null;
const oneOf=(v,list)=>list.includes(v)?v:list[0];
try{const x=JSON.parse(localStorage.getItem(KEY));if(valid(x)){if(x.dpv!==2){if(x.dp===4)x.dp=6;x.dpv=2}   // deeper default: 6 keeps the 4-play answer when time runs out
  S={...DEF,...x};
  S.turn=S.turn===1?1:0;S.sc=S.sc.map(v=>intIn(Number(v),0,999)??0);
  // (a deck count or trades left it cannot be: unknown / no limit, rather than a number that changes the advice)
  const orNull=v=>Number.isInteger(v)&&v>=0&&v<=99?v:null;
  S.tl=Array.isArray(S.tl)&&S.tl.length===2?S.tl.map(orNull):[null,null];   // older saves kept one number
  if(!Array.isArray(S.fr)||S.fr.length!==2||!S.fr.every(okHand))S.fr=[[],[]];
  S.disc=Array.isArray(S.disc)&&S.disc.length===14?S.disc.map(v=>intIn(v,0,99)??0):Array(14).fill(0);
  S.dn=orNull(S.dn);S.ps=intIn(S.ps,0,99)??0;S.pf=S.pf===0||S.pf===1?S.pf:-1;S.pfN=intIn(S.pfN,0,4)??0;
  S.cr=intIn(S.cr,1,9)??4;S.cj=intIn(S.cj,0,20)??4;S.tc=oneOf(S.tc,[1,2]);S.ac=oneOf(S.ac,[0,1,2]);S.rc=oneOf(S.rc,[0,1]);S.cap=oneOf(S.cap,[0,1]);
  S.dp=oneOf(S.dp,[6,4,2]);S.hm=oneOf(S.hm,['best','greedy']);S.ob=oneOf(S.ob,['win','win0','points']);delete S.tt}}catch(e){S=null}
if(!S)S=JSON.parse(JSON.stringify(DEF));
const $=id=>document.getElementById(id);
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
const push=()=>{hist.push(JSON.stringify({S,TS}));if(hist.length>80)hist.shift()};   // with the turn's start (TS), which Undo restores too
// the position an answer was worked out for: board, hands and whose turn (a score edit does not make it stale)
const posSig=()=>S.b.join('')+'|'+S.h.map(h=>h.join(',')).join('/')+'|'+S.turn;
const counts=list=>{const c=Array(14).fill(0);for(const r of list)c[r]++;return c};
const sum=a=>a.reduce((x,y)=>x+y,0);
const sg=x=>{const r=Math.round(x*10)/10;return (r>0?'+':r<0?'−':'±')+Math.abs(r).toFixed(1)};
const pc=x=>Math.round(x*100)+'%';
const cls=x=>x>=0.05?'pos':x<=-0.05?'neg':'';
const mvText=m=>m.cap?`${R[m.c]} onto the Joker at ${R[m.s]}`:m.c===13?`Joker at ${R[m.s]}`:`${R[m.c]} at ${R[m.s]}`;
const over=()=>S.b.every(x=>x);
const comp=()=>({copies:S.cr,jokers:S.cj});
const limit=r=>r===13?S.cj:S.cr;
// tie: what a draw is worth to the side to move. With "a tie counts as a loss" for you, a draw counts fully for the House
// on its turn, so 1 - value is exactly your chance of winning.
const opts=(view)=>({jb:3,cap:S.cap,greedy:view===0&&S.hm==='greedy',obj:S.ob==='points'?'points':'win',tie:S.ob==='win0'?view:0.5,
  tc:S.tc,recycle:!!S.rc,allCost:S.ac,tradeDepth:2,leaf:'learned'});
// Cards seen: board, both hands, and discards that left the game.
function seen(){const c=counts([...S.h[0],...S.h[1]]);S.b.forEach((x,i)=>{if(x===1)c[i]++;if(x===2)c[13]++});
  if(!S.rc)for(let i=0;i<14;i++)c[i]+=S.disc[i];return c}
// Cards of player p that may still be traded this turn: the hand minus cards drawn this turn.
function eligible(p){const c=counts(S.h[p]);for(const r of S.fr[p])if(c[r]>0)c[r]--;return c}
function resetTurn(){S.fr=[[],[]];S.pf=-1;S.pfN=0}
function baseState(view){// engine's player 0 is always the side to move
  const h0=counts(S.h[0]),h1=counts(S.h[1]),tl=S.tl.map(x=>x==null?Infinity:x);
  let st={b:S.b.slice(),h:[h0,h1],sc:S.sc.slice(),pd:[0,0],dk:deckFrom(S.b,h0,h1,comp(),S.rc?null:S.disc),
    dn:S.dn==null?Infinity:S.dn,passes:S.ps>=1?1:0,el:eligible(view),tl};
  if(view===1)st={...st,h:[h1,h0],sc:[S.sc[1],S.sc[0]],tl:[tl[1],tl[0]]};
  // the other side's card(s) not entered yet: average over them. Cards it holds that the scanner could not read count too
  // (up to 2; more would make the search too slow). The deck count (if entered) is already past those draws, as in the
  // game, so it is raised by them here for the search to take them again.
  const miss=4-sum(st.h[1]);
  if(miss>0&&st.dn>0&&sum(st.dk)>0){const n=Math.min(miss,unreadN(1-view)>=2?2:1,sum(st.dk));st.pd[1]=n;if(Number.isFinite(st.dn))st.dn+=n}
  return st}
function drawRail(best){
  $('rail').innerHTML=S.b.map((x,i)=>{const p=x?0:slotPts(S.b,i),isB=best&&best.s===i,tag=x===1?'card':x===2?'Joker':'';
    return `<button class="slot ${x===1?'c':x===2?'j':'p'+p}${isB?' best':''}" data-slot="${i}" aria-label="${R[i]} slot: ${x?tag:'empty, scores '+p}"><span class="r">${R[i]}</span>${x?`<span class="tag">${tag}</span>`:`<span class="p">+${p}</span>`}</button>`}).join('')}
// Card pickers are built once and then only enabled/disabled, so a click that lands while the page redraws
// (e.g. right after leaving a number box) still hits its button.
function pickers(id,attrs,off){const el=$(id);
  if(el.children.length!==14)el.innerHTML=R.map((r,i)=>`<button ${attrs(i)}>${i===13?'JKR':r}</button>`).join('');
  [...el.children].forEach((b,i)=>{b.disabled=off(i)})}
function render(){save();
  if(window.PortauLog)PortauLog.state(S,logSrc||'manual',logMeta);logSrc=null;logMeta=null;
  const me=S.turn===0;
  $('tMe').setAttribute('aria-pressed',me);$('tHouse').setAttribute('aria-pressed',!me);
  $('s0').value=S.sc[0];$('s1').value=S.sc[1];$('tc').value=S.tc;$('dp').value=S.dp;$('hm').value=S.hm;$('cp').value=S.cap;$('dn').value=S.dn==null?'':S.dn;
  $('ob').value=S.ob;$('ac').value=S.ac;$('rc').value=S.rc;$('cr').value=S.cr;$('cj').value=S.cj;
  $('tl0').value=S.tl[0]==null?'':S.tl[0];$('tl1').value=S.tl[1]==null?'':S.tl[1];
  const sn=seen();
  for(const p of [0,1]){const hand=S.h[p],fr=S.fr[p].slice();
    $('h'+p).innerHTML=hand.map((r,i)=>{const k=fr.indexOf(r),f=k>=0;if(f)fr.splice(k,1);
      return `<button class="chip${r===13?' jk':''}${r<13&&S.b[r]===1?' dead':''}${f?' fresh':''}" data-p="${p}" data-i="${i}" aria-label="Remove ${R[r]}"${f?' title="Drawn this turn: can be played, cannot be traded"':''}>${r===13?'JKR':R[r]}</button>`}).join('')+
      Array(Math.max(0,4-hand.length)).fill('<span class="chip ghost">add</span>').join('');
    pickers('p'+p,i=>`data-add="${p}" data-r="${i}"`,i=>hand.length>=4||sn[i]>=limit(i))}
  $('dcN').textContent=sum(S.disc);
  $('dc').innerHTML=S.disc.flatMap((n,r)=>Array(n).fill(r)).map(r=>`<button class="chip${r===13?' jk':''}" data-dc="${r}" aria-label="Remove discarded ${R[r]}">${r===13?'JKR':R[r]}</button>`).join('');
  pickers('pd',i=>`data-adddc="${i}"`,i=>sn[i]>=limit(i));
  drawRail(null);
  // Keep the previous answer (dimmed) until the new one is ready, so the page below doesn't jump.
  if(!$('verdict').innerHTML)$('verdict').innerHTML='<div class="why">Working it out…</div>';$('verdict').classList.add('busy');
  const my=++token;setTimeout(()=>{if(my===token)analyse()},0)}
function optText(x,me){
  if(x.type==='play')return mvText(x.m);
  if(x.type==='trade'){const fresh=S.fr[S.turn].includes(x.c);
    return `Trade ${x.dead?'a dead card'+(x.c<13?' ('+R[x.c]+')':''):'your '+R[x.c]}${fresh?' (not the one just drawn)':''}`}
  if(x.type==='end')return 'Turn passes';return 'Trade All & End Turn'}
// The look-ahead runs in a worker (js/solver-worker.js) where the browser allows one, so the page, and live screen
// reading with it, never waits on it. A newer position stops the old search at once. Pages opened as a file cannot
// start workers: there, and if the worker fails, the search runs on the page in small steps as before.
let SW=null,swBusy=false,swOff=location.protocol==='file:'||typeof Worker==='undefined';
function inWorker(my,job,show,fallback){if(swOff)return false;
  try{if(SW&&swBusy){SW.terminate();SW=null}if(!SW)SW=new Worker('js/solver-worker.js')}catch(e){swOff=true;return false}
  const w=SW;swBusy=true;
  // a worker already stopped for a newer position can still deliver a late message or error (a script load that failed
  // after it was stopped): that says nothing about the worker now in use, so it changes nothing
  w.onmessage=e=>{if(SW!==w)return;const d=e.data;if(d.done)swBusy=false;if(my===token)show(d.res,d.used,d.done)};
  w.onerror=e=>{e.preventDefault();w.terminate();if(SW!==w)return;SW=null;swBusy=false;swOff=true;if(my===token)fallback()};
  w.postMessage(job);return true}
function analyse(){
  const me=S.turn===0,who=me?'You':'The House',view=S.turn;
  if(over()){$('verdict').innerHTML=`<div class="big">Game over. ${S.sc[0]>S.sc[1]?'You win':S.sc[0]<S.sc[1]?'House wins':'Draw'} ${S.sc[0]}–${S.sc[1]}</div><div class="why">All 13 slots are filled.</div>`;
    $('out').innerHTML='<p class="note">Press New game to start again.</p>';$('mvTitle').textContent='Game over';$('verdict').classList.remove('busy');return}
  const st=baseState(view),opt=opts(view),win=opt.obj==='win',diff=st.sc[0]-st.sc[1],pos=posSig();
  const hs=sum(st.h[0]),deckLeft=st.dn>0&&sum(st.dk)>0,os=sum(st.h[1]);
  // no card of the side to move entered yet (a new game, or after Trade All): there is nothing to work out
  if(!hs&&deckLeft&&!unreadN(view)){lastRes=[];$('mvTitle').textContent=(me?'Your':"The House's")+' options';$('out').innerHTML='<p class="note">Options show here once the cards are in.</p>';
    $('verdict').innerHTML=`<div class="big">${me?'Add your cards':"Add the House's cards"}</div><div class="why">Tap them under <b>${me?'Your hand':'House hand'}</b>, or scan the game.</div>`;$('verdict').classList.remove('busy');return}
  const sn=seen(),over4=R.filter((r,i)=>sn[i]>limit(i));
  // a card the scanner saw but could not read is not a card still to come: say so, and where to fix it
  const uM=Math.min(unreadN(view),4-hs),uO=Math.min(unreadN(1-view),4-os),cs=n=>n===1?'1 card':n+' cards',it=n=>n===1?'it':'them';
  const unreadNote=uM||uO?` <b>Not final:</b> ${[uM?`${cs(uM)} in ${me?'your':"the House's"} hand`:'',uO?`${cs(uO)} in ${me?"the House's":'your'} hand`:''].filter(Boolean).join(' and ')} could not be read (see Needs your help).`:'';
  const unreadTxt=(n,mine,hand)=>`${mine?'Your':"The House's"} hand has ${cs(n)} the scanner could not read. Tap ${it(n)} under <b>Needs your help</b> (or add ${it(n)} under the hand) for an exact answer; until then the advice ${hand}.`;
  const warn=(uM?`<div class="warn">${unreadTxt(uM,me,'leaves '+it(uM)+' out')}</div>`:hs<4&&deckLeft?`<div class="warn">${me?'Your':"The House's"} hand shows ${hs} card${hs===1?'':'s'}. Add the card just drawn for an exact answer.</div>`:'')+
    (uO?`<div class="warn">${unreadTxt(uO,!me,'averages over what '+(uO===1?'it':'they')+' might be, which can change the best move')}</div>`:os<4&&deckLeft?`<div class="warn">${me?"The House's":'Your'} hand shows ${os} card${os===1?'':'s'}. Add its new card too; until then the solver averages over what it might be.</div>`:'')+
    (over4.length?`<div class="warn">More ${over4.join(', ')} entered than the deck holds (${S.cr} per rank, ${S.cj} Jokers). Check the cards, the discards, or the deck settings under Rules.</div>`:'');
  // Search in small steps (one option at a time) so the page stays responsive; a newer edit cancels this one.
  // Every option is valued at the first depth; deeper passes re-value every play, and other options only while
  // within a margin of the best. Answers are shown after each finished depth.
  const my=token,depths=[2,4,6].filter(d=>d<=S.dp);
  if(!inWorker(my,{st,opt,depths,budget:BUDGET},show,()=>onPage()))onPage();
  // the same search on the page itself, where a worker cannot start (the page opened as a file)
  function onPage(){const t0=Date.now(),byKey=new Map();let active=null,di=0,used=0;
  PE.memo=new Map();
  const finish=()=>{PE.memo=null;PE.deadline=Infinity;if(used)show([...byKey.values()],used,true)};
  const stepDepth=()=>{if(my!==token){PE.memo=null;return}if(di>=depths.length)return finish();
    const d=depths[di],keys=active?[...active]:optionKeys(st,opt),got=[];let ki=0;
    const stepOpt=()=>{if(my!==token){PE.memo=null;return}
      PE.deadline=used?t0+BUDGET:Infinity;PE.nodes=0;
      try{got.push(...rootOptions(st,d,opt,new Set([keys[ki]])))}catch(e){if(e!=='budget')throw e;return finish()}
      PE.deadline=Infinity;
      if(++ki<keys.length)return void setTimeout(stepOpt,0);
      for(const o of got)byKey.set(o.key,{...o,depth:d});used=d;di++;
      const best=Math.max(...got.map(o=>o.v)),margin=win?0.1:4;
      active=new Set(got.filter(o=>o.type==='play'||o.v>=best-margin).map(o=>o.key));
      if(di<depths.length)show([...byKey.values()],used,false);
      setTimeout(stepDepth,0)};
    stepOpt()};
  stepDepth()}
  function show(raw,used,done){
  // the other side's best play next (none if this play fills the last slot: the game is over)
  const res=raw.map(r=>{let hn=null,last=false;if(r.type==='play'){const b2=apply(st,0,r.m).b;last=full(b2);if(!last)hn=movesFor(b2,st.h[1],S.cap)[0]||null}
    return {...r,edge:r.v-diff,hn,last}});
  const greedySort=!me&&S.hm==='greedy';
  // a greedy House plays its highest-scoring card whenever it has a play (as the search assumes): plays first, by points
  res.sort((a,b)=>{if(greedySort){const pa=a.type==='play',pb=b.type==='play';if(pa!==pb)return pb-pa;if(pa&&b.m.pts!==a.m.pts)return b.m.pts-a.m.pts}
    return b.depth-a.depth||(win?b.v-a.v:Math.round(b.edge*10)-Math.round(a.edge*10))||(b.m?b.m.pts:0)-(a.m?a.m.pts:0)});
  lastRes=res;lastPos=pos;const r=res[0];
  const tcN=S.tc,acN=S.ac,tradesNote=[];
  const el=eligible(view);
  if(!res.some(x=>x.type==='trade')){
    if(st.sc[0]<Math.max(1,tcN))tradesNote.push(`no single trades at ${st.sc[0]} point${st.sc[0]===1?'':'s'}`);
    else if(st.tl[0]<=0)tradesNote.push('no trades left this match');
    else if(!sum(el))tradesNote.push('every card in hand was drawn this turn, so none can be traded');
    else if(!(S.rc?st.dn>0:deckLeft))tradesNote.push('the deck is empty');}
  // with no play a side must keep trading (confirmed in game) until a card fits or it can't trade any more
  const noPlay=!res.some(x=>x.type==='play');
  const nowTxt=x=>x.type==='play'?(x.m.cap?`${S.cap?'+'+S.cap:'0'}, takes Joker`:'+'+x.m.pts):x.type==='trade'?'−'+tcN:x.type==='all'?(acN?'−'+acN:'0'):'0';
  const shown=os<4&&deckLeft?' (with the cards shown)':'';   // its hand is not complete: a missing card may do better
  const what=x=>x.type==='play'?(x.last?'fills the last slot: game over':x.hn?`then ${me?'House':'you'} +${x.hn.pts} at ${R[x.hn.s]}${shown}`:`${me?'House':'you'} can't score next${shown}`):
    x.type==='trade'?`${pc(x.hit)} the new card is playable; ${noPlay?(me?'if not, trade again while you can':'if not, it trades again while it can'):'same turn continues'}`:
    x.type==='all'?`new hand, turn ends; ${pc(x.hit)} it has a play`:'no play and no trade possible';
  const mine=!me&&S.ob==='win0';   // House's turn, a tie counts as a loss for you: show your chance, not the House's
  const valTxt=x=>win?pc(mine?1-x.v:x.v):sg(x.edge),valCls=x=>win?'':cls(x.edge);
  $('mvTitle').textContent=(me?'Your':"The House's")+' options, best first';
  $('out').innerHTML=warn+`<div class="scroll"><table><thead><tr><th>Option</th><th class="n">Now</th><th>What happens</th><th class="n">${win?(me?'Win chance':mine?'Your win chance':'House win chance'):(me?'Edge':'House edge')}</th><th></th></tr></thead><tbody>`+
    res.map((x,i)=>`<tr class="${i?'':'top1'}${x.depth<used?' shallow':''}"${x.depth<used?` title="Only looked ${x.depth} plays ahead: well behind the best after that"`:''}><td>${optText(x,me)}</td><td class="n">${nowTxt(x)}</td><td>${what(x)}</td><td class="n ${valCls(x)}">${valTxt(x)}</td><td><button data-opt="${i}">${me?'Did this':'House did this'}</button></td></tr>`).join('')+
    `</tbody></table></div><p class="note">Look-ahead: ${used} plays${used<S.dp?' (cut short to stay quick; it deepens as the board fills)':''}.${tradesNote.length?' Trades: '+tradesNote.join('; ')+'.':''}${me?'':greedySort?' Plays sorted by points now, since you assume a greedy House.':' Assumes you answer well.'}</p>`;
  const after=r.type==='trade'?' Then add the card you draw (or scan); the page re-solves with it.':'';
  const head=r.type==='play'?`${who} should play <b>${mvText(r.m)}</b>`:
    r.type==='trade'?(noPlay?`No play, so ${me?'you':'the House'} must trade: <b>${optText(r,me).replace(/^Trade/,'trade')}</b> (−${tcN})`:`${who} should <b>${optText(r,me).replace(/^Trade/,'trade')}</b> (−${tcN})`):
    r.type==='end'?`No play and no trade possible: <b>${me?'your':"the House's"} turn passes</b>`:
    `${me?'No play. Best option':'House has no play. Its best option'}: <b>${optText(r,me)}</b>`;
  const why=r.type==='play'?`${r.m.cap?'Takes the Joker'+(S.cap?' for +'+S.cap:''):'+'+r.m.pts+' now'}${r.last?', the last slot: game over':r.hn?`, then ${me?'the House':'you'} can score +${r.hn.pts}${shown}`:''}.`:
    r.type==='end'?(tradesNote.length?tradesNote.join('; ').replace(/^./,c=>c.toUpperCase())+'.':''):what(r)+'.';
  // nothing to play among the cards entered, but one is missing (the card just drawn, or one not read): it may fit
  const part=noPlay&&hs<4&&deckLeft;
  if(!me){// the House's turn: nothing for you to do; its likely move is shown as information, not as advice
    const likely=r.type==='play'?`play ${mvText(r.m)}`:r.type==='end'?'none (no play and no trade possible, so its turn passes)':optText(r,false).replace(/^Trade/,'trade');
    $('verdict').innerHTML=`<div class="big">House's turn: wait</div><div class="why">Its likely move: ${likely}. ${win?`Your win chance: ${pc(1-r.v)}`:`Your edge: ${sg(-r.edge)}`}. Advice for you shows when your turn starts (your cards are the bottom row in the game).${unreadNote}</div>`}
  else if(part)$('verdict').innerHTML=`<div class="big">Add your missing card${hs<3?'s':''} first</div><div class="why">None of the ${hs===1?'one card':hs+' cards'} entered can be played, but the missing ${hs<3?'ones':'one'} may fit. Add ${hs<3?'them':'it'} under <b>Your hand</b>, or scan.${unreadNote}</div>`;
  else $('verdict').innerHTML=`<div class="big">${head}</div><div class="why">${why} ${win?`${me?'Win chance':'House win chance'}: ${pc(r.v)}`:`${me?'Edge':'House edge'} over ${used} plays: ${sg(r.edge)}`}.${after}${unreadNote}</div>`;
  if(done&&window.PortauLog)PortauLog.advice(S,{depth:used,options:res.slice(0,4).map(x=>({opt:optText(x,me),now:nowTxt(x),value:valTxt(x)}))});
  $('verdict').classList.toggle('busy',!done);if(!done)$('verdict').querySelector('.why').insertAdjacentHTML('beforeend',' <span class="deeper">Looking deeper…</span>');
  drawRail(r.type==='play'?r.m:null)}}
function playMove(m){const p=S.turn,k=S.h[p].indexOf(m.c);if(k<0)return;
  if(m.cap?S.b[m.s]!==2||m.c!==m.s:S.b[m.s]!==0||(m.c!==13&&m.c!==m.s))return;   // that slot no longer takes this card
  push();S.h[p].splice(k,1);
  if(m.cap){S.h[p].push(13);S.b[m.s]=1;S.sc[p]+=S.cap}
  else{S.sc[p]+=slotPts(S.b,m.s);S.b[m.s]=m.c===13?2:1;if(S.dn!=null&&S.dn>0)S.dn--}
  S.h[p].sort((a,b)=>a-b);S.ps=0;resetTurn();S.turn=1-p;render()}
function doTrade(x){const p=S.turn;if(S.sc[p]<Math.max(1,S.tc)||(S.tl[p]!=null&&S.tl[p]<=0))return;
  const el=eligible(p);let c=x.c;
  if(x.dead){c=S.h[p].find(r=>r<13&&S.b[r]===1&&el[r]>0);if(c===undefined)return}
  if(!(el[c]>0))return;push();
  if(!TS||TS.b!==S.b.join()||TS.turn!==S.turn)turnStart();
  S.h[p].splice(S.h[p].indexOf(c),1);S.sc[p]-=S.tc;if(S.tl[p]!=null)S.tl[p]=Math.max(0,S.tl[p]-1);
  if(!S.rc)S.disc[c]++;else if(S.dn!=null)S.dn++;
  if(S.dn!=null&&S.dn>0)S.dn--;
  if(S.pf!==p){S.pf=p;S.pfN=0}S.pfN++;TS.T++;render()}   // the page is now one trade past the turn's start
function doOption(i){const x=lastRes[i];if(!x||lastPos!==posSig())return;   // answers shown are for an older position
  logSrc='did';logMeta={action:`${S.turn?'House':'You'}: ${optText(x,S.turn===0)} (option ${i+1} of ${lastRes.length})`};
  try{doOption0(x)}finally{logSrc=null;logMeta=null}}
function doOption0(x){const p=S.turn;
  if(x.type==='play')return playMove(x.m);
  if(x.type==='trade')return doTrade(x);
  push();
  if(x.type==='end'){S.ps++;resetTurn();S.turn=1-p}
  else if(x.type==='all'){const n=S.h[p].length;S.sc[p]=Math.max(0,S.sc[p]-S.ac);
    if(!S.rc)for(const r of S.h[p])S.disc[r]++;S.h[p]=[];
    if(S.dn!=null)S.dn=Math.max(0,S.dn+(S.rc?n:0)-4);S.ps=0;resetTurn();S.turn=1-p}
  render()}
function addCard(p,r){if(S.h[p].length>=4||seen()[r]>=limit(r))return;push();S.h[p].push(r);S.h[p].sort((a,b)=>a-b);
  if(S.pf===p&&S.pfN>0){S.fr[p].push(r);S.pfN--}render()}
function removeCard(p,i){push();const r=S.h[p][i];S.h[p].splice(i,1);
  const left=S.h[p].filter(x=>x===r).length,fr=S.fr[p];while(fr.filter(x=>x===r).length>left)fr.splice(fr.indexOf(r),1);render()}
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t||t.disabled)return;const d=t.dataset;
  if(d.slot!==undefined){push();S.b[+d.slot]=(S.b[+d.slot]+1)%3;render()}
  else if(d.add!==undefined)addCard(+d.add,+d.r);
  else if(d.i!==undefined)removeCard(+d.p,+d.i);
  else if(d.opt!==undefined)doOption(+d.opt);
  else if(d.dc!==undefined){push();const r=+d.dc;if(S.disc[r]>0){S.disc[r]--;base(t=>t.disc[r]--)}render()}
  else if(d.adddc!==undefined){const r=+d.adddc;if(seen()[r]<limit(r)){push();S.disc[r]++;base(t=>t.disc[r]++);render()}}});
$('tMe').onclick=()=>{if(S.turn!==0){push();S.turn=0;resetTurn();render()}};
$('tHouse').onclick=()=>{if(S.turn!==1){push();S.turn=1;resetTurn();render()}};
$('undo').onclick=()=>{if(hist.length){const x=JSON.parse(hist.pop());S=x.S;TS=x.TS;logSrc='undo';render()}};
$('reset').onclick=()=>{push();TS=null;if(window.PortauLog)PortauLog.newMatch();S={...DEF,b:Array(13).fill(0),h:[[],[]],sc:[0,0],disc:Array(14).fill(0),tl:[null,null],fr:[[],[]],
  tc:S.tc,dp:S.dp,hm:S.hm,cap:S.cap,ob:S.ob,ac:S.ac,rc:S.rc,cr:S.cr,cj:S.cj};render()};
const num=(v,lo,hi=999)=>{const n=parseInt(v,10);return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):lo};
const optNum=v=>v===''?null:num(v,0,99);
const setScore=p=>e=>{push();S.sc[p]=num(e.target.value,0);base(t=>{t.sc[p]=S.sc[p]+(p===t.turn?t.T*S.tc:0)});render()};
$('s0').onchange=setScore(0);$('s1').onchange=setScore(1);
$('tl0').onchange=e=>{S.tl[0]=optNum(e.target.value);baseTl(0);render()};
$('tl1').onchange=e=>{S.tl[1]=optNum(e.target.value);baseTl(1);render()};
$('dn').onchange=e=>{S.dn=e.target.value===''?null:num(e.target.value,0,99);base(t=>{t.dn=S.dn==null?null:S.dn+(S.rc?0:t.T)});render()};
$('tc').onchange=e=>{S.tc=+e.target.value;render()};
$('ac').onchange=e=>{S.ac=+e.target.value;render()};
$('rc').onchange=e=>{S.rc=+e.target.value;render()};
$('cr').onchange=e=>{S.cr=num(e.target.value,1,9);render()};
$('cj').onchange=e=>{S.cj=num(e.target.value,0,20);render()};
$('cp').onchange=e=>{S.cap=+e.target.value;render()};
$('ob').onchange=e=>{S.ob=e.target.value;render()};
$('dp').onchange=e=>{S.dp=+e.target.value;render()};
$('hm').onchange=e=>{S.hm=e.target.value;render()};
// Hook for the screen reader (js/scanui.js): replace board, hands and turn with what was read.
// Cards drawn this turn stay marked; after a trade, a card that newly appears in that hand is marked as drawn.
// Trades made in the game are worked out against the start of the turn (TS: hands, scores, discards, deck count and
// trade limits when the turn began). A new turn starts whenever the board or the turn changes, since every play ends
// a turn. Within a turn the mover's score only drops by trading, so trades = drop / cost; cards in the hand that were
// not there at the start were drawn by trading (they can be played, not traded). When a rank comes back the hand looks
// the same, so the rank the advice said to trade is marked instead (or a dead card). This is worked out afresh on
// every read, so a read that lags or skips steps cannot leave stale marks behind.
// TS.T: trades the last read worked out (what the baseline is ahead of S by); TS.scOk: the starting score was read (else
// the first score read later becomes the start); TS.minc: fewest of each rank the mover's full hand showed this turn (a
// rank that dipped and is back was traded away and drawn again).
function turnStart(scOk){const p=S.turn;TS={turn:p,b:S.b.join(),h:S.h.map(h=>h.slice()),sc:S.sc.slice(),scOk:scOk||[true,true],disc:S.disc.slice(),dn:S.dn,tl:S.tl.slice(),
  T:0,minc:S.h[p].length===4?counts(S.h[p]):null}}
// an edit made by hand during the turn moves the baseline with it, so the next read keeps it
function base(fn){if(TS&&TS.b===S.b.join()&&TS.turn===S.turn)fn(TS)}
function baseTl(q){base(t=>{t.tl[q]=S.tl[q]==null?null:S.tl[q]+(q===t.turn?t.T:0)})}
const diffN=(a,b)=>{const c=counts(a);let n=0;for(const x of b)if(c[x]>0)c[x]--;else n++;return n};   // cards of b not in a
function tradeRank(p,avail){const a=lastRes[0],dead=()=>{const d=TS.h[p].find(r=>r<13&&S.b[r]===1&&avail[r]>0);return d===undefined?null:d};
  if(a&&a.type==='trade'&&S.turn===p){if(a.dead)return dead();if(avail[a.c]>0)return a.c}
  return dead()}
// a different match: 3 or more board cards gone at once (1-2 = a misread), or an almost empty board at 0-0
const newTable=(was,now,sc)=>{const gone=was.filter((x,i)=>x&&!now[i]).length;
  return gone>=3||(gone>0&&now.filter(Boolean).length<=1&&!!sc&&sc[0]===0&&sc[1]===0)};
window.PortauApp={newTable,apply(r,meta){push();logSrc=meta&&meta.src||'scan';logMeta=meta||null;
  const oldB=S.b.slice(),oldH=S.h.map(h=>h.slice()),oldSc=S.sc.slice(),oldTurn=S.turn,read=[0,1].map(p=>!!(r.scores&&r.scores[p]!=null));
  // another match on the table (board cards never leave): what was tracked in the last one no longer counts
  if(newTable(oldB,r.board,r.scores)){S.disc=Array(14).fill(0);S.dn=null;S.tl=[null,null];S.ps=0;TS=null}
  if(r.scores)r.scores.forEach((v,p)=>{if(v!=null)S.sc[p]=Math.max(0,v)});   // scores read from the screen
  S.b=r.board.slice();S.h=[r.hands[0].slice().sort((a,b)=>a-b),r.hands[1].slice().sort((a,b)=>a-b)];
  unread={h:S.h.map(h=>h.join()),n:[0,1].map(p=>meta&&meta.cards&&meta.cards[p]?meta.cards[p].filter(c=>c.r==null).length:0)};
  if((r.turn===0||r.turn===1)&&r.turn!==S.turn)S.turn=r.turn;
  const boardMoved=S.b.join()!==oldB.join();
  if(!TS||boardMoved||S.turn!==oldTurn||TS.turn!==S.turn){
    // the turn (or turns) that ended. Each card that landed in an empty slot was a normal play and drew a card (a card
    // onto a Joker draws none); trades and Trade All made on the way are worked out by stepOf (js/step.js).
    let st=null,passed=null;
    if(TS&&!oldB.some((x,i)=>x&&!S.b[i])){
      const k=S.b.filter((x,i)=>x&&!oldB[i]).length;
      if(k&&S.dn!=null)S.dn=Math.max(0,S.dn-k);
      if(read[0]&&read[1])st=stepOf({b:oldB,h:oldH,sc:oldSc,turn:oldTurn},{b:S.b,h:S.h,sc:S.sc,turn:S.turn},{tc:S.tc,cap:S.cap,ac:S.ac});
      // more of a rank than the deck holds: a misread, not a trade
      if(st&&!S.rc){const c=seen();st.gone.forEach(g=>g.forEach(x=>c[x]++));if(st.gone.flat().some(x=>c[x]>limit(x)))st=null}
      if(st)logMeta={...logMeta,step:st};
      if(!boardMoved&&S.turn!==oldTurn&&!(st&&st.all[oldTurn]))passed={p:oldTurn,h:oldH[oldTurn]}}
    const book=p=>{const T=st.trades[p];if(!S.rc)for(const x of st.gone[p])S.disc[x]++;
      if(S.dn!=null&&!S.rc)S.dn=Math.max(0,S.dn-T-(st.all[p]?4:0));if(S.tl[p]!=null)S.tl[p]=Math.max(0,S.tl[p]-T)};
    const p=S.turn;if(st)for(const q of [0,1])if(!(q===p&&st.open))book(q);
    resetTurn();turnStart(read);TS.passed=passed;
    // trades the side to move has already made this turn: its turn started with the hand and score from before them
    if(st&&st.open){const T=st.trades[p],n=counts(oldH[p]),now=counts(S.h[p]);TS.h[p]=oldH[p].slice();TS.sc[p]=S.sc[p]+T*S.tc;TS.T=T;TS.minc=n.map((v,x)=>Math.min(v,now[x]));
      for(let x=0;x<14;x++)for(let j=n[x];j<now[x];j++)S.fr[p].push(x);book(p)}}
  else{const p=S.turn,q=1-p;
    // the starting score was not read: the first score read this turn is the start (plus a point per card changed since)
    if(!TS.scOk[p]&&read[p]){TS.sc[p]=S.sc[p]+diffN(TS.h[p],S.h[p])*S.tc;TS.scOk[p]=true}
    const T=S.tc>0?Math.round((TS.sc[p]-S.sc[p])/S.tc):0;
    // no trade yet this turn: a hand that reads differently now (a card first unknown or misread) is the turn's real start
    if(read[p]&&!T&&!TS.T&&!S.fr[p].length&&!(S.pf===p&&S.pfN>0)&&S.h[p].length===4&&TS.h[p].join()!==S.h[p].join()){TS.h[p]=S.h[p].slice();TS.minc=null}
    if(S.h[p].length===4){const n=counts(S.h[p]);TS.minc=TS.minc?TS.minc.map((v,x)=>Math.min(v,n[x])):n}
    // marks on the other side's hand never carry over (only the side to move trades)
    S.fr[q]=[];
    // the turn passed with no card played, and the new hand of Trade All & End Turn shows only now
    if(TS.passed&&S.h[q].length===4&&diffN(TS.passed.h,S.h[q])>=2){const h=TS.passed.h;TS.passed=null;
      if(h.length===4&&!movesFor(S.b,counts(h),S.cap).length){if(!S.rc)for(const x of h)TS.disc[x]++,S.disc[x]++;
        if(TS.dn!=null&&!S.rc){TS.dn=Math.max(0,TS.dn-4);S.dn=Math.max(0,S.dn-4)}}}
    if(T>0&&T<=4){const t0=counts(TS.h[p]),n=counts(S.h[p]),gone=[],fr=[];
      for(let x=0;x<14;x++){for(let k=n[x];k<t0[x];k++)gone.push(x);for(let k=t0[x];k<n[x];k++)if(fr.length<T)fr.push(x)}
      // copies that left and came back since the turn began: traded away, then drawn again
      if(TS.minc)for(let x=0;x<14;x++)for(let k=TS.minc[x];k<Math.min(n[x],t0[x])&&fr.length<T;k++){fr.push(x);gone.push(x)}
      const avail=n.slice();for(const x of fr)avail[x]--;
      for(let k=gone.length;k<T&&fr.length<T;k++){const g=tradeRank(p,avail);if(g==null)break;avail[g]--;fr.push(g);gone.push(g)}
      S.fr[p]=fr;
      if(!S.rc){S.disc=TS.disc.map(v=>Math.max(0,v));for(const x of gone.slice(0,T))S.disc[x]++}
      if(TS.dn!=null)S.dn=S.rc?TS.dn:Math.max(0,TS.dn-T);   // a discard that goes back into the deck leaves its count as it was
      if(TS.tl[p]!=null)S.tl[p]=Math.max(0,TS.tl[p]-T);S.pf=-1;S.pfN=0;TS.T=T}
    else{// no trade seen on screen. Trades an earlier read worked out are undone (its score was misread); marks made by
      // "Did this" and by adding the drawn card by hand are kept
      if(TS.T){if(!S.rc)S.disc=TS.disc.map(v=>Math.max(0,v));S.dn=TS.dn;S.tl[p]=TS.tl[p];TS.T=0}
      const c=counts(S.h[p]),fr=[];for(const x of S.fr[p])if(c[x]>0){c[x]--;fr.push(x)}
      if(S.pf===p&&S.pfN>0){const o=counts(TS.h[p]);for(const x of S.h[p]){if(o[x]>0){o[x]--;continue}if(S.pfN>0&&c[x]>0){c[x]--;fr.push(x);S.pfN--}}}
      S.fr[p]=fr}}
  render()},
  // for tests/track.js: put the bookkeeping right after a slip, so that each slip is counted once
  testSet(s,fr){S.disc=s.disc.slice();S.dn=s.dn;S.fr=[[],[]];S.fr[S.turn]=fr.slice();const h=TS.h,c=S.sc[S.turn];turnStart();
    if(fr.length){TS.sc[S.turn]=c+fr.length*S.tc;TS.T=fr.length;TS.h=h}save()}};
logSrc='load';render();
}
