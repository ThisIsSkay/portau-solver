// Match log: records every change of the game state with where it came from (scan, "Did this", hand edit),
// how sure the screen reader was of each card, the advice shown, and a rules check against the previous entry.
// Entries that cannot be a legal step are flagged "needs review" (with a small picture of the screen when the
// entry came from a scan). Stored in this browser; "Download log" saves everything as one JSON file.
window.PortauLog=(()=>{
const R=['A','2','3','4','5','6','7','8','9','10','J','Q','K','JKR'];
const KEY='portau_log_v1',PKEY='portau_logpics_v1',CKEY='portau_logcloseups_v1',MAXE=1500,MAXP=30,MAXC=24;
const LEGEND={
  board:'13 slots A..K, left to right. "." empty, a rank = that card, "JKR" = Joker on the slot.',
  cards:'Hand cards. Plain = read by the scanner with confidence or carried over. "~" = read but not sure. "?" = not recognised (left out of the advice). "*" = entered or corrected by hand.',
  src:'scan-live / scan-upload = read from the screen; did = "Did this" pressed (action says what); manual = edited by hand on the page; undo = Undo pressed.',
  score:'you-house. score_from_screen says whether they were read from the game (both/you only/House only) or typed in by the player (no; typed scores can lag behind).',
  advice:'What the page recommended for this exact state, best first, with depth = plays looked ahead.',
  problems:'Rules check against the previous entry; any problem flags the entry "needs review".',
  notes:'Softer remarks (often scores not updated yet); they do not flag the entry.',
  drawn_this_turn:'Cards drawn this turn by trading: they can be played but not traded again until the next turn.',
  closeups:'Full-size pictures of card corners the scanner could not read or was unsure of (live mode, each shape once, newest 24), with its nearest guess, the distance to it (under 0.26 counts as a match) and the shape fingerprint, so they can be added to the built-in shapes.'};
let E=[],P={},C=[],pending=null,timer=null,lastAdvice=null,saveT=null;
// what was stored is checked record by record: one that is not an entry this page wrote (damaged, or edited by hand) is
// left out rather than breaking the log
const isInt=Number.isInteger,okCard=c=>Array.isArray(c)&&isInt(c[0])&&c[0]>=-1&&c[0]<14&&(c[1]==null||typeof c[1]==='string');
const okEntry=e=>!!e&&typeof e==='object'&&isInt(e.n)&&isInt(e.match)&&typeof e.time==='string'&&typeof e.src==='string'&&(e.turn===0||e.turn===1)&&
  Array.isArray(e.sc)&&e.sc.length===2&&e.sc.every(Number.isFinite)&&Array.isArray(e.b)&&e.b.length===13&&e.b.every(v=>v===0||v===1||v===2)&&
  Array.isArray(e.h)&&e.h.length===2&&e.h.every(h=>Array.isArray(h)&&h.every(okCard))&&['events','problems','notes'].every(k=>e[k]==null||Array.isArray(e[k]))&&
  (e.disc==null||Array.isArray(e.disc)&&e.disc.length===14&&e.disc.every(v=>isInt(v)&&v>=0&&v<100))&&(e.fr==null||Array.isArray(e.fr)&&e.fr.every(Array.isArray));
try{const x=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(x))E=x.filter(okEntry)}catch(e){}
try{const x=JSON.parse(localStorage.getItem(PKEY));if(x&&typeof x==='object')for(const [k,v] of Object.entries(x))if(typeof v==='string'&&v.startsWith('data:image/'))P[k]=v}catch(e){}
try{const x=JSON.parse(localStorage.getItem(CKEY));if(Array.isArray(x))C=x.filter(c=>c&&typeof c==='object')}catch(e){}
for(const e of E)if(e.pic&&!P[e.pic])delete e.pic;
const $=id=>document.getElementById(id);
// storage full: the older half is dropped, in memory too, only once the newer half has been saved (if even that does
// not fit, everything stays in memory and still goes into Download log)
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}};
const save=()=>{clearTimeout(saveT);saveT=setTimeout(()=>{
  if(!put(KEY,E)){const half=E.slice(-Math.floor(E.length/2));if(put(KEY,half))E=half}
  if(!put(PKEY,P)){const k=Object.keys(P),old=k.slice(0,Math.ceil(k.length/2)),half={...P};for(const id of old)delete half[id];if(put(PKEY,half))dropPics(old)}
  if(!put(CKEY,C)){const half=C.slice(-Math.floor(C.length/2));if(put(CKEY,half))C=half}},300)};
// pictures dropped (the newest MAXP are kept): entries stop pointing at them
function dropPics(ids){if(!ids.length)return;for(const id of ids)delete P[id];const gone=new Set(ids);for(const e of E)if(gone.has(e.pic))delete e.pic}
const last=()=>E[E.length-1];
const match=()=>last()?last().match:1;
// an entry's position: the advice shown is matched to it, so everything the advice depends on is in it (discards, cards
// drawn this turn, cards in the deck, trades left and the rules settings)
const sigOf=S=>JSON.stringify([S.b,S.h,S.sc,S.turn,S.ps,S.disc,S.fr,settingsOf(S)]);
// times are stored in UTC and shown in the player's own time zone
const clock=t=>{const d=new Date(t);return isNaN(d)?t.slice(11,19):d.toLocaleTimeString([],{hour12:false})};
const txtCard=c=>c[0]<0?'?':R[c[0]]+(c[1]||'');
const boardTxt=b=>b.map((x,i)=>x===0?'.':x===2?'JKR':R[i]).join(' ');
const who=p=>p===0?'You':'House';
const multi=list=>{const m=new Map();for(const c of list)if(c[0]>=0)m.set(c[0],(m.get(c[0])||0)+1);return m};
const minus=(a,b)=>{const m=multi(b),out=[];for(const c of a){if(c[0]<0)continue;const n=m.get(c[0])||0;if(n>0)m.set(c[0],n-1);else out.push(c[0])}return out};
// Hand cards as [rank (-1 unknown), mark]: from the scanner's own list when this entry is a scan, otherwise
// carried over from the previous entry (new cards added by hand get "*").
function handsOf(S,src,meta,prev){
  return [0,1].map(p=>{
    if(meta&&meta.cards){const out=meta.cards[p].map(c=>[c.r==null?-1:c.r,c.r==null?'':c.conf==='unsure'?'~':c.conf==='hand'?'*':'']);
      return out.sort((a,b)=>(a[0]<0)-(b[0]<0)||a[0]-b[0])}
    const pool=prev&&prev.match===match()?prev.h[p].slice():[];
    return S.h[p].map(r=>{const k=pool.findIndex(c=>c[0]===r);if(k>=0){const c=pool.splice(k,1)[0];return [r,c[1]]}
      return [r,src==='manual'?'*':'']})})}
function check(prev,cur,set,step){   // step: what stepOf (js/step.js) worked out for a scan that came after several steps
  const probs=[],notes=[],events=[];
  // card counts: board + hands (+ discards when they leave the game) can't exceed the deck
  const n=Array(14).fill(0);cur.b.forEach((x,i)=>{if(x===1)n[i]++;if(x===2)n[13]++});
  for(const h of cur.h)for(const c of h)if(c[0]>=0)n[c[0]]++;
  if(!set.rc&&cur.disc)cur.disc.forEach((k,i)=>n[i]+=k);
  n.forEach((k,i)=>{const lim=i===13?set.cj:set.cr;if(k>lim)probs.push(`${k} × ${R[i]} on the table${!set.rc?' (incl. discards)':''}, but the deck holds ${lim}: a misread or wrong entry`)});
  cur.h.forEach((h,p)=>{if(h.length>4)probs.push(`${who(p)} shows ${h.length} cards (max 4)`);
    const u=h.filter(c=>c[0]<0).length;if(u)probs.push(`${u} card${u>1?'s':''} in ${p?"the House's":'your'} hand not recognised`);
    const s=h.filter(c=>c[1]==='~').map(c=>R[c[0]]);if(s.length)probs.push(`${p?'House':'Your'} ${s.join(', ')} read without confidence: check it`)});
  if(!prev||prev.match!==cur.match)return {probs,notes,events};
  // plays: who played is whoever's hand lost that card (else whose turn it was); points are counted in turn order
  const placed=[],caps=[],gain=[0,0],lost=[0,1].map(p=>minus(prev.h[p],cur.h[p]));
  for(let i=0;i<13;i++){const a=prev.b[i],b=cur.b[i];if(a===b)continue;
    if(a===0){const c=b===2?13:i,sp=step&&step.plays.find(x=>x.s===i);
      let p=sp?sp.p:[0,1].find(q=>lost[q].includes(c));if(sp){const k=lost[p].indexOf(c);if(k>=0)lost[p].splice(k,1)}
      else if(p!==undefined)lost[p].splice(lost[p].indexOf(c),1);
      else{const had=[0,1].filter(q=>prev.h[q].some(x=>x[0]===c)),unk=[0,1].filter(q=>prev.h[q].some(x=>x[0]<0)||prev.h[q].length<4);
        p=had.includes(prev.turn)?prev.turn:had.length?had[0]:unk.includes(prev.turn)?prev.turn:unk.length?unk[0]:-1}
      if(p<0)probs.push(`${R[c]} appeared at slot ${R[i]}, but it was in neither hand`);
      placed.push({i,c,p})}
    else if(a===2&&b===1){let p=[0,1].find(q=>lost[q].includes(i));if(p!==undefined)lost[p].splice(lost[p].indexOf(i),1);
      events.push(`${p===undefined?'Joker':who(p)+' took the Joker'} at ${R[i]} with a ${R[i]}`);if(p!==undefined)gain[p]+=set.cap;caps.push({i,p:p===undefined?-1:p})}
    else probs.push(`Slot ${R[i]} went from ${a===1?'card':'Joker'} to ${b===0?'empty':b===1?'card':'Joker'}: a board card never leaves or changes`)}
  placed.sort((x,y)=>(x.p!==prev.turn)-(y.p!==prev.turn));const bb=prev.b.slice();
  for(const x of placed){const pts=slotPts(bb,x.i);bb[x.i]=x.c===13?2:1;if(x.p>=0)gain[x.p]+=pts;
    events.push(`${x.p<0?'Someone':who(x.p)} played ${R[x.c]} at ${R[x.i]} (+${pts})`)}
  // trades made on the way (between two reads)
  if(step)for(const p of [0,1]){const T=step.trades[p],g=step.gone[p].map(r=>R[r]).join(' ');gain[p]-=T*set.tc+(step.all[p]?set.ac:0);
    if(step.all[p])events.push(`${who(p)} traded all (${g})`);else if(T)events.push(`${who(p)} traded ${g||'a card'}${T>step.gone[p].length&&g?' and drew a rank back':''} (−${T*set.tc})`)}
  // with both scores read from the screen, the points must match the rules
  // (a capture, a rank played onto its Joker, scores the capture setting)
  const plays=placed.concat(caps);
  if(cur.scoreRead&&prev.scoreRead&&cur.scoreRead.every(Boolean)&&prev.scoreRead.every(Boolean)&&plays.length&&plays.length<=2&&caps.every(x=>x.p>=0))
    for(const p of [0,1]){const ds=cur.sc[p]-prev.sc[p];if(ds!==gain[p]&&ds>=0)probs.push(`${who(p)} scored ${ds>=0?'+':''}${ds} on screen, but the rules give +${gain[p]} for ${plays.filter(x=>x.p===p).length?'that play':'no play'}: a misread, or a scoring rule to check`)}
  if(placed.length>2)probs.push(`${placed.length} cards appeared on the board at once: some steps were missed`);
  const empty=cur.b.every(x=>x===0);
  const boardMoved=cur.b.some((v,i)=>v!==prev.b[i]);   // a capture changes the board too: it is not a trade
  if(!placed.length&&!boardMoved&&!empty)for(const p of [0,1]){if(step&&(step.all[p]||step.trades[p]))continue;const out=minus(prev.h[p],cur.h[p]),inn=minus(cur.h[p],prev.h[p]);
    const ds=cur.sc[p]-prev.sc[p];
    if(out.length>1&&out.length===inn.length&&set.tc>0&&ds===-out.length*set.tc&&cur.turn===p)events.push(`${who(p)} traded ${out.map(r=>R[r]).join(' ')} for ${inn.map(r=>R[r]).join(' ')} (${out.length} trades)`);
    else if(out.length===1&&inn.length===1){events.push(`${who(p)} traded ${R[out[0]]} for ${R[inn[0]]}`);
      if(ds!==-set.tc)notes.push(`${who(p)} score ${ds>=0?'+':''}${ds} for a trade that costs ${set.tc}`)}
    else if(out.length===1&&!inn.length&&ds===-set.tc)events.push(`${who(p)} traded ${R[out[0]]} (new card not entered yet)`);
    else if(out.length&&!inn.length&&cur.h[p].length===0)events.push(`${who(p)} traded all (${out.map(r=>R[r]).join(' ')})`);
    else if(!out.length&&!inn.length&&ds<0&&set.tc>0&&ds%set.tc===0&&cur.turn===prev.turn&&cur.turn===p){const k=-ds/set.tc;
      events.push(`${who(p)} traded ${k===1?'a card':k+' cards'} and drew the same rank back${cur.fr&&cur.fr[p]&&cur.fr[p].length?' (marked as drawn: '+cur.fr[p].map(r=>R[r]).join(' ')+')':''}`)}
    else{if(inn.length)events.push(`${who(p)} hand + ${inn.map(r=>R[r]).join(' ')}`);if(out.length)events.push(`${who(p)} hand − ${out.map(r=>R[r]).join(' ')}`)}}
  for(const p of [0,1]){const ds=cur.sc[p]-prev.sc[p];if(ds<0&&!events.some(e=>e.startsWith(who(p)+' traded')))notes.push(`${who(p)} score went down by ${-ds} with no trade seen`)}
  if(placed.length===1&&!(cur.scoreRead&&cur.scoreRead.every(Boolean))&&cur.sc[0]===prev.sc[0]&&cur.sc[1]===prev.sc[1])notes.push('Scores unchanged after a play (not updated yet?)');
  if(cur.turn!==prev.turn)events.push(`Turn: ${who(cur.turn)}`);
  return {probs,notes,events}}
function settingsOf(S){return {tc:S.tc,ac:S.ac,rc:S.rc,cap:S.cap,cr:S.cr,cj:S.cj,ob:S.ob,dp:S.dp,hm:S.hm,dn:S.dn,tl:S.tl}}
function add(S,src,meta){
  const prev=last(),h=handsOf(S,src,meta,prev);
  let m=match();
  // a new match: the board was cleared, or 3+ board cards are gone at once (another game; 1-2 = a misread, flagged below)
  if(prev&&prev.match===m&&prev.b.some(x=>x)&&(S.b.every(x=>x===0)||window.PortauApp.newTable(prev.b,S.b,S.sc)))m++;
  const set=settingsOf(S),setS=JSON.stringify(set);
  const e={n:(prev?prev.n:0)+1,match:m,time:new Date().toISOString(),src,turn:S.turn,sc:S.sc.slice(),b:S.b.slice(),h,disc:S.disc?S.disc.slice():null,fr:S.fr?S.fr.map(x=>x.slice()):null,ps:S.ps,sig:sigOf(S)};
  if(!prev||prev.match!==m||prev.setS!==setS){e.settings=set}e.setS=setS;
  if(meta&&meta.action)e.action=meta.action;
  e.scoreRead=meta&&meta.scoreRead?meta.scoreRead.slice():prev&&prev.match===m&&prev.sc.join()===S.sc.join()?prev.scoreRead:null;
  const c=check(prev,e,set,meta&&meta.step);e.events=c.events;e.problems=c.probs;e.notes=c.notes;
  // why a scan changed the turn: the game's label, or the hand a card that landed came from
  if(meta&&meta.turnWhy&&/^scan/.test(src))e.events=e.events.map(x=>/^Turn: /.test(x)?`${x} (${meta.turnWhy})`:x);
  if(S.b.every(x=>x))e.events.push(`Game over: ${S.sc[0]>S.sc[1]?'you win':S.sc[0]<S.sc[1]?'House wins':'draw'} ${S.sc[0]}–${S.sc[1]}`);
  if(lastAdvice&&lastAdvice.sig===e.sig)e.advice=lastAdvice.info;
  if(e.problems.length&&meta&&meta.canvas){try{const cv=meta.canvas,w=Math.min(640,cv.width),k=w/cv.width,t=document.createElement('canvas');
      t.width=w;t.height=Math.round(cv.height*k);t.getContext('2d').drawImage(cv,0,0,t.width,t.height);
      const id='p'+e.n+'_'+Date.now();P[id]=t.toDataURL('image/jpeg',0.6);e.pic=id;
      const ks=Object.keys(P);if(ks.length>MAXP)dropPics(ks.slice(0,ks.length-MAXP))}catch(err){}}
  // a card identified later by hand fills the "?" it replaced in earlier entries of the same run
  if(meta&&meta.corrected){const {p,r}=meta.corrected;
    for(let i=E.length-1;i>=0&&E[i].match===m;i--){const k=E[i].h[p].findIndex(c=>c[0]<0);if(k<0)break;
      E[i].h[p][k]=[r,'*'];E[i].h[p].sort((a,b)=>(a[0]<0)-(b[0]<0)||a[0]-b[0]);E[i].problems=E[i].problems.filter(x=>!/not recognised/.test(x)||E[i].h[p].some(c=>c[0]<0));
      (E[i].notes=E[i].notes||[]).push(`${p?'House':'Your'} ? identified later as ${R[r]}`)}}
  E.push(e);if(E.length>MAXE)E=E.slice(-MAXE);save();draw()}
// Called by the app after every redraw. Scans, "Did this" and Undo are logged at once; hand edits are logged
// once the page has been left alone for a moment, so typing in a hand card by card gives one entry.
function state(S,src,meta){if(src==='load')return;   // page opened: nothing changed
  const snap=JSON.parse(JSON.stringify(S)),sig=sigOf(S);
  const l=last();if(l&&l.src==='new-game'&&!l.sig&&S.b.every(x=>x===0)&&!S.h[0].length&&!S.h[1].length){l.sig=sig;save();return}   // the cleared table itself
  const lastSig=pending?pending.sig:last()?last().sig:null;
  if(src==='manual'){if(sig===lastSig)return;clearTimeout(timer);pending={S:snap,sig};
    timer=setTimeout(()=>{const p=pending;pending=null;if(p&&(!last()||last().sig!==p.sig))add(p.S,'manual',null)},1500);return}
  flush();
  if(sig===(last()&&last().sig)&&!(meta&&(meta.action||meta.corrected)))return;
  add(snap,src,meta)}
// a hand edit still waiting to be logged is logged now (before another change, a new match or an export)
function flush(){if(!pending)return;clearTimeout(timer);const p=pending;pending=null;if(!last()||last().sig!==p.sig)add(p.S,'manual',null)}
function advice(S,info){lastAdvice={sig:sigOf(S),info};const l=last();if(l&&l.sig===lastAdvice.sig){l.advice=info;save();draw()}}
function newMatch(){flush();const l=last();if(l)l.endMarked=true;E.push({n:(l?l.n:0)+1,match:match()+1,time:new Date().toISOString(),src:'new-game',
  turn:0,sc:[0,0],b:Array(13).fill(0),h:[[],[]],sig:'',events:['New game pressed'],problems:[],notes:[]});if(E.length>MAXE)E=E.slice(-MAXE);save();draw()}
function closeup(c){C.push({time:new Date().toISOString(),match:match(),...c});if(C.length>MAXC)C=C.slice(-MAXC);save()}
function exportObj(){flush();return {format:'portau-log',version:1,exported:new Date().toISOString(),page:location.href.split('#')[0],legend:LEGEND,
  entries:E.map(e=>{const o={n:e.n,match:e.match,time:e.time,src:e.src,turn:who(e.turn),score:e.sc.join('-'),board:boardTxt(e.b),
      you:e.h[0].map(txtCard).join(' '),house:e.h[1].map(txtCard).join(' ')};
    o.score_from_screen=e.scoreRead?(e.scoreRead[0]&&e.scoreRead[1]?'both':e.scoreRead[0]?'you only':e.scoreRead[1]?'House only':'no'):'no';
    if(e.fr&&e.fr.some(x=>x.length))o.drawn_this_turn=e.fr.map((x,p)=>x.length?who(p)+': '+x.map(r=>R[r]).join(' '):'').filter(Boolean).join('; ');
    if(e.disc&&e.disc.some(x=>x))o.discards=e.disc.flatMap((k,i)=>Array(k).fill(R[i])).join(' ');
    for(const k of ['action','events','problems','notes','advice','settings','pic','note'])if(e[k]!==undefined&&!(Array.isArray(e[k])&&!e[k].length))o[k]=e[k];
    if(e.problems&&e.problems.length)o.needs_review=true;return o}),
  pictures:P,closeups:C}}
function download(){const blob=new Blob([JSON.stringify(exportObj(),null,1)],{type:'application/json'}),a=document.createElement('a');
  const d=new Date(),pad=x=>String(x).padStart(2,'0');a.href=URL.createObjectURL(blob);
  a.download=`portau-log-${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function clear(){if(!confirm('Delete the whole match log in this browser?'))return;clearTimeout(timer);pending=null;E=[];P={};C=[];lastAdvice=null;save();draw()}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function draw(){const L=$('lgList');if(!L)return;const m=match(),cur=E.filter(e=>e.match===m),bad=E.filter(e=>e.problems&&e.problems.length).length;
  $('lgSum').textContent=E.length?`Match ${m}: ${cur.length} entr${cur.length===1?'y':'ies'}. ${E.length} in all, ${bad} need${bad===1?'s':''} review.`:'Nothing recorded yet. Every change of the game state is logged here.';
  L.innerHTML=cur.slice(-40).reverse().map(e=>{const flag=e.problems&&e.problems.length;
    const top=e.advice&&e.advice.options&&e.advice.options[0];
    return `<li class="lg${flag?' bad':''}"><div class="lgh"><b>#${e.n}</b> <span class="note">${esc(clock(e.time))} · ${esc(e.src)} · ${who(e.turn)} to move · ${e.sc.join('–')}</span>`+
      `${e.pic&&P[e.pic]?` <button data-lgpic="${esc(e.pic)}">picture</button>`:''} <button data-lgnote="${e.n}">${e.note?'edit note':'add note'}</button></div>`+
      (e.action?`<div>Did: <b>${esc(e.action)}</b></div>`:'')+
      (e.events&&e.events.length?`<div>${e.events.map(esc).join(' · ')}</div>`:'')+
      `<div class="lgs">${esc(boardTxt(e.b))} | You ${esc(e.h[0].map(txtCard).join(' '))} | House ${esc(e.h[1].map(txtCard).join(' '))}</div>`+
      (top?`<div class="note">Advice: ${esc(top.opt)} (${esc(top.value)})</div>`:'')+
      (flag?`<div class="lgp">Needs review: ${e.problems.map(esc).join('; ')}</div>`:'')+
      (e.notes&&e.notes.length?`<div class="note">${e.notes.map(esc).join('; ')}</div>`:'')+
      (e.note?`<div class="lgn">Note: ${esc(e.note)}</div>`:'')+`</li>`}).join('')}
document.addEventListener('click',ev=>{const t=ev.target.closest('button');if(!t)return;
  if(t.id==='lgDl')download();else if(t.id==='lgClr')clear();
  else if(t.dataset.lgpic){const src=P[t.dataset.lgpic];if(src){const w=window.open();if(w)w.document.write(`<title>Log picture</title><img src="${src}" style="max-width:100%">`)}}
  else if(t.dataset.lgnote){const e=E.find(x=>x.n===+t.dataset.lgnote);if(!e)return;const v=prompt('Note for this entry (e.g. "House actually played 9 at 9"):',e.note||'');
    if(v!==null){e.note=v.trim()||undefined;save();draw()}}});
document.addEventListener('DOMContentLoaded',draw);
return {state,advice,newMatch,download,exportObj,closeup,entries:()=>E}})();
