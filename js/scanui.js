// Screen-reading panel: upload, paste, live window capture, pop-out answer, teach-by-tapping.
{
const $=id=>document.getElementById(id);
const KEY='portau_glyphs_v2';   // v1 shapes used an older fingerprint and are not reused
let mine=[];try{const x=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(x))mine=x.filter(t=>t&&Array.isArray(t.v)&&t.v.length===320&&Number.isInteger(t.r))}catch(e){}
const lib=()=>PORTAU_TEMPLATES.glyphs.concat(mine);
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(mine))}catch(e){}};
const R=PortauScan.RANKS;
let applied=null,last=null,lastFrame=null,stream=null,timer=null,video=null,lastSig='',win=[],mem={},pip=null,slotFix={},starting=false,session=0;
const msg=t=>{$('scMsg').textContent=t};
// Live scan speed (Scan speed list): ms between reads, how many recent reads vote on each card and how many must agree
// (about the last second at 5 a second and up), and the capture frame rate, kept above the read rate so reads see new
// frames. A read takes about 15-30 ms once the table and the turn labels have been found.
const RATES={500:{win:3,agree:2,fps:10},200:{win:5,agree:3,fps:15},100:{win:9,agree:5,fps:30},50:{win:15,agree:8,fps:30}};
// 10 a second unless another speed was chosen (a stored 5 a second is the default of older versions)
let period=100;try{period=+(localStorage.getItem('portau_scanrate2')||(localStorage.getItem('portau_scanrate')||'').replace(/^200$/,''))}catch(e){}if(!RATES[period])period=100;   // storage may be blocked
// The game often draws only a few new pictures a second while the browser is in front, so fewer reads come in than were
// asked for. The vote then spans the reads of about the last second, but never fewer than 3 of 5 (fewer let a misread
// through when reads come slowly), rather than waiting for as many reads as at full speed.
function cfg(){const full=RATES[period],w=win.filter(x=>win[win.length-1].t-x.t<1100),span=w.length>1?w[w.length-1].t-w[0].t:0;
  let n=span?Math.round(1+(w.length-1)*1000/span):full.win;n=Math.max(Math.min(5,full.win),Math.min(full.win,n));if(n%2===0)n--;
  return {win:n,agree:n>=full.win?full.agree:(n+1)/2,fps:full.fps}}
const holdN=()=>Math.max(2,cfg().win);   // a hand is held about a second (see vote)
// A change that is proven needs no full vote: the newest reads (2 or more, over at least 0.1 s) are complete (4 known
// cards in each hand, both scores, the turn label) and exactly alike, no card moves, and the step from what is shown is
// a legal one in which the board, both hands and both scores add up (stepOf). A misread card does not add up, so it
// still has to win the vote, as does the first read of a table. Returns how many reads agree, 0 when not proven.
const whole=z=>z.turn!=null&&!z.scores.includes(null)&&z.hands.every(h=>h.length===4&&!h.includes(null));
function settled(){const z=win[win.length-1],a=applied;if(!whole(z)||!a||!whole(a))return 0;
  const key=w=>JSON.stringify([w.board,w.hands,w.turn,w.scores]),k=key(z);
  const still=w=>w.wf.every((v,i)=>Math.abs(v-z.wf[i])<0.03)&&[0,1].every(p=>w.gl[p].length===z.gl[p].length&&w.gl[p].every((g,i)=>{const G=z.gl[p][i].box,b=g.box;
    return Math.abs(b.x+b.w/2-G.x-G.w/2)<G.h*0.15&&Math.abs(b.y+b.h/2-G.y-G.h/2)<G.h*0.15}));
  let n=1;for(let i=win.length-2;i>=0&&key(win[i])===k&&still(win[i]);i--){n++;if(z.t-win[i].t>=100)break}
  if(n<2||z.t-win[win.length-n].t<100)return 0;
  const v=(id,d)=>{const e=$(id);return e?+e.value:d},st=s=>({b:s.board,h:s.hands,sc:s.scores,turn:s.turn});
  return stepOf(st(a),st(z),{tc:v('tc',1),cap:v('cp',0),ac:v('ac',0)})?n:0}
let lastDraw=0,drawSig='';
function show(f,r,live){lastFrame=f;last=r;$('scOut').hidden=false;
  // live: redraw the preview when the reading changes, and at least twice a second
  if(live){const s=JSON.stringify([r.board,r.hands,r.turn]),t=performance.now();if(s===drawSig&&t-lastDraw<500)return r.hands.flat().filter(v=>v==null).length;drawSig=s;lastDraw=t}
  // preview with boxes
  const c=$('scView'),sc=Math.min(1,900/f.W);c.width=Math.round(f.W*sc);c.height=Math.round(f.H*sc);const x=c.getContext('2d');
  x.drawImage(f.canvas,0,0,c.width,c.height);x.lineWidth=2;x.font='bold 14px Inter,sans-serif';
  for(const b of r.boxes){if(b.kind==='slot'){x.strokeStyle=b.state===2?'#e0aa2a':b.state?'#5fd39c':'rgba(255,255,255,.35)';
      x.strokeRect((b.cx-b.w*.32)*sc,(b.cy-b.h*.3)*sc,b.w*.64*sc,b.h*.6*sc)}
    else if(!b.empty&&b.box){const ok=b.cl.rank!=null;x.strokeStyle=ok?'#5fd39c':'#ff5a36';x.strokeRect(b.box.x*sc-2,b.box.y*sc-2,b.box.w*sc+4,b.box.h*sc+4);
      x.fillStyle=ok?'#5fd39c':'#ff5a36';x.fillText(ok?R[b.cl.rank]:'?',(b.box.x+b.box.w)*sc+4,(b.box.y+b.box.h/2)*sc+5)}}
  // card chips
  const cards=r.boxes.filter(b=>(b.kind==='hand'&&!b.empty)||(b.kind==='slot'&&b.state));
  $('scCards').innerHTML='';
  cards.forEach(b=>{const btn=document.createElement('button');btn.className='sccard'+(b.kind==='hand'&&b.cl.rank==null?' unk':'');
    const cv=document.createElement('canvas');cv.width=40;cv.height=52;const g=b.box||{x:b.cx-b.w/2,y:b.cy-b.h/2,w:b.w,h:b.h};
    const pad=b.kind==='hand'?g.h*0.4:0;cv.getContext('2d').drawImage(f.canvas,g.x-pad*0.3,g.y-pad*0.3,g.w+pad*1.2,g.h+pad*1.2,0,0,40,52);
    const who=b.kind==='slot'?'Board '+R[b.i]:b.p===0?'You':'House';
    const lab=b.kind==='slot'?(b.state===2?'Joker':'Card'):(b.cl.rank==null?'?':R[b.cl.rank]);
    btn.append(cv);const t=document.createElement('span');t.textContent=lab;btn.append(t);const sm=document.createElement('small');sm.textContent=who;btn.append(sm);
    btn.onclick=()=>teach(b);$('scCards').append(btn)});
  $('scCount').textContent=`${PORTAU_TEMPLATES.glyphs.length} built in, ${mine.length} learned in this browser.`;
  const unknown=r.hands.flat().filter(v=>v==null).length;
  return unknown}
// Cards that need identifying stay in a tray (with a picture taken when they were seen) until you identify them or
// clear the tray, so a live refresh cannot hide them before you tap. The same shape is listed once.
let need=[];
// the card's top-left corner (rank and suit), in frame pixels: around the mark the scanner found, else where it usually is
function cornerRect(f,b){if(b.p===1){const c=PortauScan.cardBox(f,b.cx,b.cy,b.w,b.h);if(c)return {x:c.x-c.w*0.06,y:c.y-c.h*0.05,w:c.w*0.66,h:c.h*0.62}}
  if(b.box){const B=b.box;return {x:B.x-B.h*1.5,y:B.y-B.h*0.7,w:B.h*4.2,h:B.h*4.8}}
  return {x:b.cx-b.w*0.5,y:b.cy-b.h*0.7,w:b.w*0.6,h:b.h*0.75}}
function crop(f,b,maxH,type,q){const g=cornerRect(f,b),k=Math.min(1,maxH/g.h),cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(g.w*k));cv.height=Math.max(1,Math.round(g.h*k));
  cv.getContext('2d').drawImage(f.canvas,g.x,g.y,g.w,g.h,0,0,cv.width,cv.height);return cv.toDataURL(type,q)}
// rank marks are printed in blue or red; the green and yellow of the face-card artwork never is one
function artInk(f,box){let n=0,g=0;for(let y=box.y|0;y<box.y+box.h;y++)for(let x=box.x|0;x<box.x+box.w;x++){const i=(y*f.W+x)*4,r=f.d[i],G=f.d[i+1],B=f.d[i+2],mn=Math.min(r,G,B);
  if(mn>165&&Math.max(r,G,B)-mn<70)continue;n++;if(G>B+20&&G>r-40)g++}return n>4&&g/n>0.25}
function addNeed(b,f){if(need.some(n=>n.p===b.p&&PortauScan.gdist(n.glyph,b.glyph)<0.12))return;
  need.push({p:b.p,glyph:b.glyph,img:crop(f,b,120)});if(need.length>6)need.shift();drawNeed();closeup(b,f,'not recognised')}
// close-ups for the match log (full size, so they can be turned into built-in shapes): cards not recognised, and cards
// read without confidence, each shape once
let cu=[];
function closeup(b,f,why){if(!window.PortauLog||!PortauLog.closeup||cu.some(c=>c.p===b.p&&PortauScan.gdist(c.glyph,b.glyph)<0.12))return;
  cu.push({p:b.p,glyph:b.glyph});if(cu.length>40)cu.shift();
  PortauLog.closeup({who:b.p===0?'You':'House',why,guess:b.cl.guess!=null?R[b.cl.guess]:null,dist:+(b.cl.d||1).toFixed(3),aspect:+b.glyph.aspect.toFixed(3),
    v:b.glyph.v.map(x=>+x.toFixed(2)),img:crop(f,b,200,'image/jpeg',0.85)})}
function drawNeed(){const box=$('scNeed');box.hidden=!need.length;if(!need.length){box.innerHTML='';return}
  box.innerHTML='<div class="scneedh"><b>Needs your help:</b> tap a card and pick its rank. These stay here until you do. <button id="scNeedClr">Clear</button></div><div class="sccards"></div>';
  const row=box.querySelector('.sccards');
  need.forEach((n,i)=>{const btn=document.createElement('button');btn.className='sccard unk';const im=new Image();im.src=n.img;im.alt="card to identify";btn.append(im);
    const t=document.createElement('span');t.textContent='?';btn.append(t);const sm=document.createElement('small');sm.textContent=n.p===0?'You':'House';btn.append(sm);
    btn.onclick=()=>teach({kind:'hand',p:n.p,glyph:n.glyph,tray:true});row.append(btn)});   // teaching from here also fills its "?" in the log
  $('scNeedClr').onclick=()=>{need=[];drawNeed()}}
// how many of the reads saw the same shape at the same place (a card at rest; one sliding in changes every read)
const seenIn=(reads,b,tol=0.08)=>reads.filter(x=>x.gl&&x.gl[b.p].some(g=>Math.abs(g.box.x+g.box.w/2-b.box.x-b.box.w/2)<b.box.h*0.3&&
  Math.abs(g.box.y+g.box.h/2-b.box.y-b.box.h/2)<b.box.h*0.3&&PortauScan.gdist(g,b.glyph)<tol)).length;
// cards of read r to put in the tray: those not recognised, plus (live) cards whose rank the vote did not settle.
// Live, a shape must also turn up in as many of the reads before as a vote needs (2 of the 4 before at 5 a second) (cards caught mid-animation change every read), the
// game must not be over (the end screen dims and moves the cards), and it must not be face-card artwork.
function needFrom(r,f,hands,board,recent){if(board&&board.every(Boolean))return;
  for(const p of [0,1]){if(!hands[p].includes(null))continue;
  const left=hands[p].filter(v=>v!=null);
  for(const b of r.boxes){if(b.kind!=='hand'||b.p!==p||b.empty||!b.glyph)continue;const k=b.cl.rank==null?-1:left.indexOf(b.cl.rank);
    if(k>=0){left.splice(k,1);continue}
    if(!b.box||artInk(f,b.box))continue;
    if(recent&&seenIn(recent,b)<cfg().agree-1)continue;
    addNeed(b,f)}}}
// conf for the match log: sure / unsure (accepted, but close to another rank) / unknown
const confOf=b=>b.cl.rank==null?'unknown':b.cl.stack||(b.cl.d<0.18&&b.cl.margin>0.08)?'sure':'unsure';
const confs=r=>[0,1].map(p=>r.boxes.filter(b=>b.kind==='hand'&&b.p===p&&!b.empty).map(confOf));
const scoreVals=r=>Array.isArray(r.scores)?r.scores.slice():r.scores?[r.scores.you,r.scores.house].map(x=>x&&x.value!=null?x.value:null):[null,null];
function applyRead(r,src,corrected){const conf=r.conf||confs(r);
  const clean={board:r.board,hands:r.hands.map(h=>h.filter(v=>v!=null)),turn:r.turn,scores:scoreVals(r)};
  const cards=[0,1].map(p=>r.hands[p].map((v,i)=>({r:v,conf:v==null?'unknown':corrected&&corrected.p===p&&corrected.r===v?'hand':conf[p][i]})));
  applied={board:r.board.slice(),hands:r.hands.map(h=>h.slice()),turn:r.turn,scores:clean.scores};
  window.PortauApp.apply(clean,{src,cards,canvas:lastFrame&&lastFrame.canvas,corrected,scoreRead:clean.scores.map(v=>v!=null),turnWhy:r.turnWhy||(r.turn==null?null:'game label')})}
// Live reads flicker: a card can drop to "?" or briefly look like another rank. While the board and the turn stay the
// same, a hand can only change by a trade, and a trade costs a point. So: a "?" keeps the card last read in that hand,
// and a hand that changes while that player's score (read from the screen) stays the same is a misread and is ignored.
function scoreMsg(r){const v=scoreVals(r);if(v[0]!=null&&v[1]!=null)return `Scores read: you ${v[0]}, House ${v[1]}.`;
  return `${v[0]==null&&v[1]==null?'Scores':v[0]==null?'Your score':"The House's score"} could not be read: check ${v[0]==null&&v[1]==null?'them':'it'} below, since scores decide trades and the win chance.`}
// a card still sliding into its slot can read as a Joker: if a hand lost that rank and no hand lost a Joker, it is the card
function fixBoard(r){const a=applied;if(!a)return r;const n=(h,v)=>h.filter(x=>x===v).length;let b=null;
  const jk=[0,1].some(p=>n(a.hands[p],13)>n(r.hands[p],13));
  for(let i=0;i<13;i++)if(!a.board[i]&&r.board[i]===2&&!jk&&[0,1].some(p=>n(a.hands[p],i)>n(r.hands[p],i))){b=b||r.board.slice();b[i]=1}
  return b?{...r,board:b}:r}
// While the board and the turn stay the same a card leaves a hand only by a trade, paid for with a point, or as the card
// that just landed (shown in the hand a moment longer). allow[p]: such departures not yet seen in hand p; the score can
// drop a read before or after the hand changes. A hand the rule keeps refusing is taken once the vote has shown it, with
// every card read clearly, for 1.5 s (an earlier misread put right, not a flicker).
let allow=[0,0],stick=[null,null];
const known=x=>x.filter(v=>v!=null),minus=(x,y)=>{const o=y.slice();return x.filter(v=>{const k=o.indexOf(v);if(k<0)return true;o.splice(k,1);return false})};
function persists(p,now,cf){const sig=known(now).sort((x,y)=>x-y).join(),t=Date.now();
  if(!stick[p]||stick[p].sig!==sig){stick[p]={sig,t,n:1};return false}
  return ++stick[p].n>=3&&t-stick[p].t>=1500&&now.every((v,i)=>v==null||!cf||cf[i]==='sure')}
function stabilise(r){const a=applied;
  if(!a||a.turn!==r.turn||a.board.join()!==r.board.join()){allow=[0,0];stick=[null,null];
    // the card that landed (a Joker covered by its rank: that rank) may still be in a hand: it is about to leave it
    if(a)for(let i=0;i<13;i++){const q=!a.board[i]&&r.board[i]?(r.board[i]===2?13:i):a.board[i]===2&&r.board[i]===1?i:-1;
      if(q>=0)for(const p of [0,1])if(r.hands[p].includes(q))allow[p]++}
    return {r,held:0}}
  const sc=scoreVals(r),conf=r.conf?r.conf.map(c=>c.slice()):confs(r);let held=0;const hands=[];const tc=+($('tc')&&$('tc').value)||1;
  for(const p of [0,1]){const now=r.hands[p],was=a.hands[p];
    const same=(x,y)=>known(x).sort().join()===known(y).sort().join();
    // a card that vanished or turned into another rank while no point was paid is a misread; a card that only arrives
    // (the draw after a play or a trade) is real
    if(sc[p]!=null&&a.scores[p]!=null&&sc[p]!==a.scores[p])allow[p]=Math.max(0,allow[p]+Math.round((a.scores[p]-sc[p])/tc));   // paid for a trade (or a misread score put right)
    const gone=minus(known(was),known(now)).length;
    if(sc[p]!=null&&a.scores[p]!=null&&gone>allow[p]&&!persists(p,now,conf[p])){
      // keep the earlier hand (cards the earlier read did not know are taken from this read)
      const keep=was.slice(),miss=known(now);for(const v of keep)if(v!=null){const k=miss.indexOf(v);if(k>=0)miss.splice(k,1)}
      for(let i=0;i<keep.length;i++)if(keep[i]==null&&miss.length)keep[i]=miss.shift();
      if(!same(keep,now))held++;hands.push(keep);conf[p]=keep.map(()=>'sure');continue}
    allow[p]=Math.max(0,allow[p]-gone);stick[p]=null;
    // fill "?" from cards of the earlier read that are missing now (a voted read has done this already: its "?" were
    // unreadable in 3 of the last 5 reads, or its earlier card was gone in 3 of them)
    if(r.voted){hands.push(now.slice());continue}
    const pool=known(was);for(const v of now)if(v!=null){const k=pool.indexOf(v);if(k>=0)pool.splice(k,1)}
    hands.push(now.map((v,i)=>{if(v==null&&pool.length){held++;conf[p][i]='sure';return pool.shift()}return v}))}
  return {r:{...r,hands,conf},held}}
// Every play ends a turn. Right after a play the board already shows the new card while the game's turn label still
// shows the player who made it, so the page would ask that player to play again. Each card that lands on the board
// (or covers a Joker) passes the turn whatever the label says, until the label agrees (or 4 seconds pass).
let turnHold=null;
// Who played the card that just landed: the player whose hand it left. Hands are compared with every hand shown since
// the board last changed, since a card can leave a hand before it lands (and the game's label can switch before it
// lands too) and the new card is drawn after. When the hands cannot tell (the card drawn is the same rank, or a card is
// unread), each card landed passes the turn once, and the hands are checked again for 3 s in case they catch up.
// epoch.flip: the turn shown changed with no card played: the label switching early for the card about to land, or the
// end of a turn with no play. A card that lands within 2.5 s of it is counted from the turn before it, unless the side
// that had the turn held no card it could play (a turn ends without a play only then): that was a real end of turn.
let epoch=null,pend=null;
const cnt=(h,q)=>h.filter(x=>x===q).length;
function noteHands(a){const sig=a.board.join(),t=Date.now();
  if(!epoch||epoch.sig!==sig)epoch={sig,max:[Array(14).fill(0),Array(14).fill(0)],unk:[false,false],turn:a.turn,flip:null};
  else if(a.turn!==epoch.turn){epoch.flip={from:epoch.turn,at:t};epoch.turn=a.turn}
  for(const p of [0,1]){if(a.hands[p].includes(null))epoch.unk[p]=true;for(let q=0;q<14;q++)epoch.max[p][q]=Math.max(epoch.max[p][q],cnt(a.hands[p],q))}}
// could hand p have played this board (as far as the hands shown this epoch tell)? A Joker fits an empty slot; a rank
// fits its own slot when empty, or takes the Joker on it
const couldPlay=(p,b)=>epoch.unk[p]||epoch.max[p].some((n,q)=>n>0&&(q===13?b.includes(0):b[q]===0||b[q]===2));
function playedBy(max,hands,q){const gone=p=>max[p][q]>cnt(hands[p],q)+cnt(hands[p],null),kept=p=>cnt(hands[p],q)>=max[p][q];
  return gone(0)&&kept(1)?0:gone(1)&&kept(0)?1:null}
const leftTxt=(q,m)=>`${R[q]} left ${m?"the House's":'your'} hand`;
function fixTurn(r){const a=applied;if(!a||!(a.turn===0||a.turn===1))return r;
  // another match on the table: nothing tracked in the last one says whose turn it is, only the label does
  if(window.PortauApp.newTable(a.board,r.board,r.scores)){epoch=null;pend=null;turnHold=null;return r}
  noteHands(a);
  // seen: the reads agreed on a label (a vote that could not decide, or a read with no label, says nothing)
  const seen=r.turn!=null&&r.turnSeen!==false;if(r.turn==null)r={...r,turn:a.turn};
  let k=0,q=null;const now=Date.now();
  for(let i=0;i<13;i++){if(!a.board[i]&&r.board[i]){k++;q=r.board[i]===2?13:i}else if(a.board[i]===2&&r.board[i]===1){k++;q=i}}
  if(k){pend=null;const m=k===1?playedBy(epoch.max,r.hands,q):null;let t,why;
    if(m!=null){t=1-m;why=leftTxt(q,m)}
    else{const fl=epoch.flip&&now-epoch.flip.at<2500?epoch.flip:null,from=fl&&couldPlay(fl.from,a.board)?fl.from:a.turn;t=k%2?1-from:from;why=k===1?'a card landed':k+' cards landed';
      if(k===1)pend={max:epoch.max,q,sig:r.board.join(),until:now+3000,sc:r.scores?r.scores.slice():null}}
    turnHold=seen&&r.turn===t?null:{t,until:now+4000,why};return {...r,turn:t,turnWhy:why}}
  if(pend){// a score that dropped since: a trade by the side now to move, which says nothing about who played
    if(now>pend.until||pend.sig!==r.board.join()||(pend.sc&&r.scores&&[0,1].some(p=>r.scores[p]!=null&&pend.sc[p]!=null&&r.scores[p]<pend.sc[p])))pend=null;
    else{const m=playedBy(pend.max,r.hands,pend.q);
      if(m!=null){const t=1-m,why=leftTxt(pend.q,m);pend=null;turnHold=seen&&r.turn===t?null:{t,until:now+4000,why};return {...r,turn:t,turnWhy:why}}}}
  if(turnHold){if((seen&&r.turn===turnHold.t)||now>turnHold.until){turnHold=null;return r}return {...r,turn:turnHold.t,turnWhy:turnHold.why}}
  return r}
// some 20,000 pixels across the frame (fewer could miss one card's corner or one digit of a score changing): the same picture twice (capture slower than reads) is read once, so one
// frame cannot vote twice; a picture that stays the same is still read every 250 ms
let frameSig=-1,frameT=0,reads=[];
function sameFrame(f){let h=0;const n=f.d.length/4,step=Math.max(1,Math.floor(n/20011));for(let i=0;i<n;i+=step){const j=i*4;h=(h*31+f.d[j]+f.d[j+1]*7+f.d[j+2]*13)|0}
  const t=performance.now();if(h===frameSig&&t-frameT<250)return true;frameSig=h;frameT=t;return false}
// a very large capture (the game over 1.25 times the size the reader was made for) is shrunk to that size first
let shrink={w:0,k:1};
function scan(src,auto){let f;if(!auto||shrink.w!==src.videoWidth)shrink={w:auto?src.videoWidth:0,k:1};
  try{f=PortauScan.frame(src,shrink.k)}catch(e){msg('Could not read that image.');return}
  if(auto&&sameFrame(f))return;
  const r=PortauScan.read(f,lib(),PORTAU_TEMPLATES.text,auto&&last?last.pose:null);
  if(auto){reads.push(performance.now());while(reads.length&&reads[0]<performance.now()-2000)reads.shift()}
  if(!r.pose){msg(auto?'Looking for the Portau table… make sure the whole table is visible in the shared window.':'Could not find the Portau table in that picture. Use a screenshot that shows the whole table.');return}
  if(auto&&shrink.k===1&&r.pose.k>1.25)shrink.k=1/r.pose.k;
  slotFix={};const unknown=show(f,r,auto);
  const n=r.board.filter(Boolean).length,hc=r.hands.map(h=>h.length);
  if(!auto){needFrom(r,f,r.hands,null,null);win=[];mem={};epoch=null;pend=null;turnHold=null;allow=[0,0];stick=[null,null];slotFix={};lastSig='';applyRead(r,'scan-upload');msg(`Read ${n} card${n===1?'':'s'} on the board, ${hc[0]} in your hand and ${hc[1]} in the House's. ${r.turn===0?'Your turn.':r.turn===1?"House's turn.":"Couldn't see whose turn it is (no PLAYING label), so it was left as it was: set it with My turn / House's turn if needed."}${unknown?` ${unknown} card${unknown>1?'s':''} not recognised yet and left out of the advice: tap the red one below and pick its rank.`:''} ${scoreMsg(r)}`);return}
  // live: every slot, card, label and score is what most of the recent reads agree on (3 of the last 5 at 5 a second;
  // see PortauScan.vote and RATES), so a
  // read that catches a card mid-animation is outvoted; the result is applied when it differs from what is shown
  const gl=[0,1].map(p=>r.boxes.filter(b=>b.kind==='hand'&&b.p===p&&!b.empty&&b.glyph&&b.glyph.box).map(b=>b.glyph));
  win.push({board:r.board.slice(),hands:r.hands.map(h=>h.slice()),turn:r.turn,scores:scoreVals(r),conf:confs(r),gl,t:performance.now(),wf:r.boxes.filter(b=>b.kind==='slot').map(b=>b.wf)});const cf=cfg();while(win.length>cf.win)win.shift();
  const q=settled(),v=q?PortauScan.vote(win.slice(-q),applied,2,mem,holdN()):PortauScan.vote(win,applied,cf.agree,mem,holdN());if(!v)return;
  needFrom(r,f,v.hands,v.board,win.slice(0,-1));
  // shapes read without confidence, seen the same in 3 reads: a close-up for the log
  if(!v.board.every(Boolean))for(const b of r.boxes)if(b.kind==='hand'&&!b.empty&&b.glyph&&b.cl.rank!=null&&confOf(b)==='unsure'&&v.hands[b.p].includes(b.cl.rank)&&
    b.box&&seenIn(win.slice(0,-1),b)>=cfg().agree-1)closeup(b,f,'read without confidence as '+R[b.cl.rank]);
  const st=stabilise(fixTurn(fixBoard(v)));const sig=JSON.stringify([st.r.board,st.r.hands,st.r.turn,st.r.scores]);   // scores too: a trade that draws the same rank changes only the score
  if(sig===lastSig)return;lastSig=sig;applyRead(st.r,'scan-live');
  const unk2=st.r.hands.flat().filter(v=>v==null).length;
  msg(unk2?`Live: ${unk2} card${unk2>1?'s':''} in hand not recognised and left out of the advice. Tap ${need.length?'it in the Needs your help box':'the red card below'} and pick its rank.`:`Live: following the game. Last read ${new Date().toLocaleTimeString()}. ${scoreMsg(st.r)}`)}
function teach(b){const box=$('scPick');box.hidden=false;
  const opts=b.kind==='slot'?[[b.i,'Card ('+R[b.i]+')'],[13,'Joker']]:R.map((r,i)=>[i,i===13?'JKR':r]);
  box.innerHTML=`<b>${b.kind==='slot'?'Board slot '+R[b.i]:(b.p===0?'Your':"House's")+' card'}: what is it?</b><div class="pick">${opts.map(([v,l])=>`<button data-r="${v}">${l}</button>`).join('')}<button data-r="x">Cancel</button></div>`;
  box.onclick=e=>{const t=e.target.closest('button');if(!t)return;box.hidden=true;if(t.dataset.r==='x')return;const r=+t.dataset.r;
    if(b.glyph){mine.push({r,src:b.kind==='slot'?2:b.p,aspect:+b.glyph.aspect.toFixed(3),v:b.glyph.v.map(x=>+x.toFixed(2))});save()}
    if(b.glyph&&b.kind==='hand'){need=need.filter(n=>!(n.p===b.p&&PortauScan.gdist(n.glyph,b.glyph)<0.12));drawNeed()}
    if(b.kind==='slot'){slotFix[b.i]=r===13?2:1;last.board[b.i]=slotFix[b.i];b.state=slotFix[b.i]}
    else{const res=PortauScan.read(lastFrame,lib(),PORTAU_TEMPLATES.text);
      for(const i in slotFix){res.board[i]=slotFix[i];const sb=res.boxes.find(x=>x.kind==='slot'&&x.i===+i);if(sb)sb.state=slotFix[i]}last=res}
    const unk=show(lastFrame,last);applyRead(last,'scan-corrected',b.kind==='hand'?{p:b.p,r}:null);lastSig='';win=[];mem={};   // older reads do not outvote a correction
    msg(unk?`Learned. ${unk} more to identify.`:'Learned. All cards recognised.')}}
// inputs
function fromFile(file){const img=new Image(),done=()=>URL.revokeObjectURL(img.src);img.onload=()=>{scan(img,false);done()};
  img.onerror=()=>{done();msg('That file could not be opened as a picture. Use a PNG, JPG or WebP screenshot.')};img.src=URL.createObjectURL(file)}
$('scFile').onchange=e=>{const file=e.target.files[0];if(!file)return;fromFile(file);e.target.value=''};
document.addEventListener('paste',e=>{const it=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(!it)return;e.preventDefault();
  fromFile(it.getAsFile())});
document.addEventListener('dragover',e=>{if([...e.dataTransfer.items].some(i=>i.type.startsWith('image/')))e.preventDefault()});
document.addEventListener('drop',e=>{const file=[...e.dataTransfer.files].find(f=>f.type.startsWith('image/'));if(!file)return;e.preventDefault();
  fromFile(file)});
async function startLive(){if(!navigator.mediaDevices?.getDisplayMedia){msg('This browser cannot capture a window. Use Chrome or Edge on a PC, or upload/paste screenshots instead.');return}
  if(starting||stream)return;starting=true;const my=++session;let s;
  try{s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:RATES[period].fps},audio:false})}catch(e){if(my===session)msg('Screen capture was not started.');return}
  finally{starting=false}
  if(my!==session||stream){s.getTracks().forEach(t=>t.stop());return}   // stopped (or started again) while the browser asked
  stream=s;video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=stream;await video.play().catch(()=>{});
  if(my!==session)return;
  stream.getVideoTracks()[0].addEventListener('ended',stopLive);
  // a new capture starts from scratch: what was last read live, and where the table was, may be stale (another window,
  // another size, or the game moved on while stopped)
  applied=null;last=null;
  $('scLive').hidden=true;$('scStop').hidden=false;lastSig='';win=[];mem={};epoch=null;pend=null;turnHold=null;allow=[0,0];stick=[null,null];msg('Live: watching the game…');
  reads=[];frameSig=-1;
  const tick=()=>{if(!timer)return;const t0=performance.now();if(video.readyState>=2&&video.videoWidth)scan(video,true);
    if(timer)timer=setTimeout(tick,Math.max(10,period-(performance.now()-t0)))};
  clearTimeout(timer);clearInterval(hzTimer);timer=setTimeout(tick,0);hzTimer=setInterval(showHz,1000)}
// scans actually made in the last 2 seconds (fewer than chosen when the computer cannot keep up, or the game picture
// does not change)
let hzTimer=null;
function showHz(){const el=$('scHz');if(!el)return;if(!timer){el.textContent='';return}
  const t=performance.now(),n=reads.filter(x=>x>t-2000).length;el.textContent=`now ${(n/2).toFixed(n<20?1:0)}/s`}
function setRate(v){period=RATES[v]?+v:100;try{localStorage.setItem('portau_scanrate2',String(period))}catch(e){}
  while(win.length>cfg().win)win.shift();
  const tr=stream&&stream.getVideoTracks()[0];if(tr&&tr.applyConstraints)tr.applyConstraints({frameRate:RATES[period].fps}).catch(()=>{})}
if($('scRate')){$('scRate').value=String(period);$('scRate').onchange=e=>setRate(e.target.value)}
function stopLive(){session++;clearTimeout(timer);timer=null;clearInterval(hzTimer);hzTimer=null;showHz();stream?.getTracks().forEach(t=>t.stop());stream=null;$('scLive').hidden=false;$('scStop').hidden=true;msg('Live scan stopped.')}
$('scLive').onclick=startLive;$('scStop').onclick=stopLive;
// pop-out answer window that stays on top (Chrome and Edge)
if('documentPictureInPicture' in window){$('scPip').hidden=false;
  $('scPip').onclick=async()=>{if(pip){pip.close();return}
    pip=await documentPictureInPicture.requestWindow({width:420,height:150});
    pip.document.body.style.cssText='margin:0;background:#0f4a36;color:#eaf3ee;font:16px/1.4 Inter,system-ui,sans-serif;padding:12px';
    const st=pip.document.createElement('style');st.textContent='.big{font:700 22px Oxanium,Inter,sans-serif;color:#fff}.big b{color:#ff5a36}.why{color:#cfe2d7;font-size:14px;margin-top:4px}';pip.document.head.append(st);
    const box=pip.document.createElement('div');pip.document.body.append(box);
    const sync=()=>{box.innerHTML=$('verdict').innerHTML};sync();const mo=new MutationObserver(sync);mo.observe($('verdict'),{childList:true,subtree:true});
    pip.addEventListener('pagehide',()=>{mo.disconnect();pip=null})}}
$('scExport').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(mine));msg(`Copied ${mine.length} learned shapes.`)}catch(e){msg('Copy was blocked by the browser.')}};
$('scForget').onclick=()=>{mine=[];save();msg('Forgot the shapes learned in this browser.');if(lastFrame)show(lastFrame,PortauScan.read(lastFrame,lib(),PORTAU_TEMPLATES.text))};
window.PortauScanUI={resetTurn:()=>{epoch=null;pend=null;turnHold=null;allow=[0,0];stick=[null,null]},win:()=>win,stabilise:r=>stabilise(r),fixBoard:r=>fixBoard(r),fixTurn:r=>fixTurn(r),setApplied:a=>{applied=a},needCount:()=>need.length};   // for tests
}
