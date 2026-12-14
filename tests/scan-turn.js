// Whose turn it is, live: the label hidden gives no turn (not a guess), and a card that lands passes the turn to the
// other side of the hand it left, whichever of the label and the card changes first.
// Needs Playwright: node tests/scan-turn.js   (SHOT=table.png also checks a read with the PLAYING label painted out)
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const url='file://'+path.resolve(__dirname,'..','index.html');
(async()=>{const b=await chromium.launch();const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto(url);
const res=await p.evaluate(()=>{const U=PortauScanUI,out=[];
  const B=[0,0,0,0,0,0,0,0,0,0,1,0,0],B7=B.slice();B7[6]=1;const BJ=B.slice();BJ[3]=2;const BJ4=BJ.slice();BJ4[3]=1;
  // ranks are 0-based (A=0 … 7=6 … K=12, Joker 13); one voted read; the pipeline as live mode runs it, and what it applies becomes the shown state
  const step=(board,h0,h1,turn,sc=[5,5])=>{const v={board,hands:[h0,h1],turn,scores:sc,conf:[h0.map(()=>'sure'),h1.map(()=>'sure')],voted:true};
    const st=U.stabilise(U.fixTurn(U.fixBoard(v)));U.setApplied({board:st.r.board.slice(),hands:st.r.hands.map(h=>h.slice()),turn:st.r.turn,scores:sc});return st.r.turn};
  const run=(name,start,steps,want)=>{U.resetTurn();U.setApplied(start);
    const got=steps.map(s=>step(...s));out.push((JSON.stringify(got)===JSON.stringify(want)?'ok   ':'FAIL ')+name+': '+JSON.stringify(got)+(JSON.stringify(got)===JSON.stringify(want)?'':' want '+JSON.stringify(want)))};
  const Y=[3,6,12,13],H=[1,4,8,9],S0={board:B,hands:[Y,H],turn:0,scores:[5,5]},S1={board:B,hands:[Y,H],turn:1,scores:[5,5]};
  run('you play 7, the card lands before the label switches',{...S0,hands:[[3,6,7,12],H]},
    [[B7,[1,3,7,12],H,0],[B7,[1,3,7,12],H,1]],[1,1]);
  run('you play 7, the label switches before the card lands',{...S0,hands:[[3,6,7,12],H]},
    [[B,[3,7,12],H,1],[B7,[1,3,7,12],H,1],[B7,[1,3,7,12],H,1]],[1,1,1]);
  run('House plays 7, the label switches first',{...S1,hands:[Y,[1,4,6,8]]},
    [[B,Y,[1,4,8],0],[B7,Y,[1,4,8,11],0]],[0,0]);
  run('label first, and your hand still shows the 7 when it lands (fixed once it updates)',{...S0,hands:[[3,6,7,12],H]},
    [[B,[3,6,7,12],H,1],[B7,[3,6,7,12],H,1],[B7,[1,3,7,12],H,1]],[1,0,1]);
  run('you play your Joker at 4; House takes it with its 4',{...S0},
    [[BJ,[3,6,12,0],H,1],[BJ4,[3,6,12,0],[1,8,9,13],0]],[1,0]);
  run('you play 7 and draw another 7 (hands cannot tell): passed once',{...S0,hands:[[3,6,7,12],H]},
    [[B7,[3,6,7,12],H,0]],[1]);
  run('label not seen for a while: turn kept',S0,[[B,Y,H,null],[B,Y,H,null],[B,Y,H,0]],[0,0,0]);
  run('turn ended with no card played (label only)',S0,[[B,Y,H,1]],[1]);
  return out});
res.forEach(x=>console.log(x));
if(process.env.SHOT){const src='data:image/'+(process.env.SHOT.endsWith('webp')?'webp':'png')+';base64,'+fs.readFileSync(process.env.SHOT).toString('base64');
  const r=await p.evaluate(async src=>{const S=PortauScan,G=PORTAU_TEMPLATES;const im=new Image();im.src=src;await im.decode();
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
    const a=S.read(S.frame(c),G.glyphs,G.text),b2=S.read(S.frame(c),G.glyphs,G.text,a.pose),L=b2.pose.labelAt[a.turn],k=a.pose.k;
    x.fillStyle='#101418';x.fillRect(L.x-10*k,L.y-8*k,G.label.w*k*1.6+20*k,G.label.h*k*1.6+16*k);
    return [a.turn,S.read(S.frame(c),G.glyphs,G.text).turn,S.read(S.frame(c),G.glyphs,G.text,b2.pose).turn]},src);
  res.push((r[0]!=null&&r[1]==null&&r[2]==null?'ok   ':'FAIL ')+`PLAYING label painted out: no turn given (read ${r[0]}, then ${r[1]} / ${r[2]} live)`);console.log(res[res.length-1])}
console.log('errors',errs);await b.close();process.exit(res.some(x=>x.startsWith('FAIL'))||errs.length?1:0)})();
