// Checks the live vote (each card is what at least 3 of the last 5 reads agree on). Plain Node: node tests/scan-vote.js
const S=require('../js/scan.js');
const R='A 2 3 4 5 6 7 8 9 10 J Q K JKR'.split(' ');
const hd=s=>s.split(' ').map(x=>x==='?'?null:R.indexOf(x)),txt=h=>h.slice().sort((a,b)=>(a==null?99:a)-(b==null?99:b)).map(v=>v==null?'?':R[v]).join(' ');
const B=Array(13).fill(0);B[0]=1;B[6]=1;
const rd=(you,o={})=>({board:o.board||B,hands:[hd(you),hd(o.house||'2 3 4 5')],turn:o.turn===undefined?0:o.turn,scores:o.sc||[10,8]});
const prev={board:B,hands:[hd('A 7 K K'),hd('2 3 4 5')],turn:0,scores:[10,8]};
const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);
let v=S.vote([rd('A 7 K K'),rd('A 7 K K')],prev);ok(v===null,'2 reads: not enough to decide');
v=S.vote([rd('A 7 K K'),rd('A 7 Q K'),rd('A 7 K K'),rd('A 7 K K')],prev);ok(txt(v.hands[0])==='A 7 K K','1 misread out of 4: the other 3 win ('+txt(v.hands[0])+')');
v=S.vote([rd('A 7 K K'),rd('A ? K K'),rd('A 7 Q K'),rd('A 7 K K'),rd('6 7 K K')],prev);
ok(txt(v.hands[0])==='A 7 K K','a different card misread in 3 of 5 reads, no two alike: still right ('+txt(v.hands[0])+')');
// a real change (played a K, drew a 5) needs 3 reads before it shows
const seq=['A 7 K K','A 7 K K','A 7 K 5','A 7 K 5','A 7 K 5'];
v=S.vote(seq.slice(0,4).map(h=>rd(h)),prev);ok(txt(v.hands[0])==='A 7 K K','2 reads of a new hand: keep the old one');
v=S.vote(seq.map(h=>rd(h)),prev);ok(txt(v.hands[0])==='A 5 7 K','3 reads of a new hand: it shows ('+txt(v.hands[0])+')');
// a card that is never recognised stays unknown
v=S.vote([rd('A 7 K ?'),rd('A 7 K ?'),rd('A 7 K ?')],prev);ok(txt(v.hands[0])==='A 7 K ?'&&v.conf[0][3]==='unknown'&&v.undecided[0]===0,'an unrecognised card stays "?" ('+txt(v.hands[0])+')');
// a card flipping between two ranks is left unknown (and flagged as undecided)
v=S.vote([rd('A 7 K 6'),rd('A 7 K 9'),rd('A 7 K 6'),rd('A 7 K 9'),rd('A 7 K 9')],prev);ok(txt(v.hands[0])==='A 7 9 K','3 of 5 say 9: 9 ('+txt(v.hands[0])+')');
v=S.vote([rd('A 7 K 6'),rd('A 7 K 9'),rd('A 7 K 6'),rd('A 7 K 9')],prev);ok(txt(v.hands[0])==='A 7 K ?'&&v.undecided[0]===1,'2 say 6, 2 say 9 (the second K gone in all 4): unknown and undecided ('+txt(v.hands[0])+')');
const prev6={...prev,hands:[hd('A 6 7 K'),prev.hands[1]]};
v=S.vote([rd('A 7 K 6'),rd('A 7 K 9'),rd('A 7 K 6'),rd('A 7 K 9')],prev6);ok(txt(v.hands[0])==='A 6 7 K','2 say 6, 2 say 9, 6 shown: 6 stays ('+txt(v.hands[0])+')');
// after a trade, a new card that is never recognised shows as "?", not as the card traded away
v=S.vote([rd('A 7 K ?',{sc:[9,8]}),rd('A 7 K ?',{sc:[9,8]}),rd('A 7 K ?',{sc:[9,8]})],prev);ok(txt(v.hands[0])==='A 7 K ?','traded a K, drew a card not recognised: "?" ('+txt(v.hands[0])+')');
// a hand that is one card short in 1 read of 4 (card mid-flight)
v=S.vote([rd('A 7 K K'),rd('A 7 K'),rd('A 7 K K'),rd('A 7 K K')],prev);ok(txt(v.hands[0])==='A 7 K K','a card missing from 1 read: still 4 cards');
// board: a slot that flashes as a Joker in 1 read is ignored; a slot filled in 3 reads shows
const BJ=B.slice();BJ[4]=2;const B5=B.slice();B5[4]=1;
v=S.vote([rd('A 7 K K'),rd('A 7 K K',{board:BJ}),rd('A 7 K K'),rd('A 7 K K')],prev);ok(v.board[4]===0,'a Joker flash in 1 read is ignored');
v=S.vote([rd('A 7 K K',{board:BJ}),rd('A 7 K K',{board:B5}),rd('A 7 K K',{board:B5}),rd('A 7 K K',{board:B5})],prev);ok(v.board[4]===1,'a card in 3 of 4 reads shows');
// turn and scores: "not read" is no vote; a one-off misread score is ignored
v=S.vote([rd('A 7 K K',{turn:1}),rd('A 7 K K',{turn:null}),rd('A 7 K K',{turn:1}),rd('A 7 K K',{turn:null})],prev);ok(v.turn===1,'turn read 1 twice and not read twice: 1');
v=S.vote([rd('A 7 K K',{turn:1}),rd('A 7 K K',{turn:0}),rd('A 7 K K',{turn:null}),rd('A 7 K K',{turn:null})],prev);ok(v.turn===0,'turn readings disagree: keep the one shown');
v=S.vote([rd('A 7 K K',{sc:[10,8]}),rd('A 7 K K',{sc:[16,8]}),rd('A 7 K K',{sc:[10,8]}),rd('A 7 K K',{sc:[10,null]})],prev);ok(v.scores[0]===10&&v.scores[1]===8,'score misread once: ignored');
v=S.vote([rd('A 7 K K',{sc:[9,8]}),rd('A 7 K K',{sc:[9,8]}),rd('A 7 K K',{sc:[9,8]})],prev);ok(v.scores[0]===9,'score changed in 3 reads: shows');
// confidence comes from the newest read that has the card
const c=[0,1].map(()=>['sure','sure','unsure','sure']);
v=S.vote([{...rd('A 7 K K'),conf:c},{...rd('A 7 K K'),conf:c},{...rd('A 7 K K'),conf:c}],prev);ok(v.conf[0].join()==='sure,sure,unsure,sure','card confidence carried over');
// mid-animation the old card can be voted out a read before the new one is agreed on: the shown hand is held for up to
// 5 reads rather than flashing a "?"; a card that stays unreadable shows as "?" after that
{const mem={},w=[rd('A 7 K K'),rd('A 7 K K'),rd('A 7 K 5'),rd('A 7 K ?'),rd('A 7 K ?')];v=S.vote(w,prev,3,mem);
 ok(txt(v.hands[0])==='A 7 K K'&&v.held[0]===1,'old card voted out, new one not agreed yet: the shown hand stays ('+txt(v.hands[0])+')');
 let n=1;while(n<6){v=S.vote(w,prev,3,mem);n++;if(!v.held[0])break}
 ok(txt(v.hands[0])==='A 7 K ?'&&n===5,'still unreadable after 5 reads: "?" ('+txt(v.hands[0])+' after '+n+' reads)');
 v=S.vote([rd('A 7 K 5'),rd('A 7 K 5'),rd('A 7 K 5')],prev,3,mem);ok(txt(v.hands[0])==='A 5 7 K'&&!v.held[0],'once agreed, the new hand shows at once');}
v=S.vote([rd('A 7 K K'),rd('A 7 Q K'),rd('A 7 K K')],null);ok(v===null,'nothing shown yet: 3 reads are not enough');
v=S.vote([rd('A 7 K K'),rd('A 7 Q K'),rd('A 7 K K'),rd('A 7 K K'),rd('A 7 K K')],null);ok(txt(v.hands[0])==='A 7 K K','nothing shown yet: decided on 5 reads');
// nothing shown yet: a slot, turn or score seen only once is not taken from the newest read, and a hand the reads
// contradict waits for more reads
{const hd=h=>({board:Array(13).fill(0),hands:[h,[5,6,7,8]],turn:0,scores:[0,0]});
 const w=[[0,0,10],[0,0,10],[1,null,9],[1,null,9],[2,1,19]].map(([x,turn,sc])=>({...hd([0,1,2,3]),board:[x,...Array(12).fill(0)],turn,scores:[sc,8]}));
 ok(S.vote(w,null)===null,'nothing shown yet: a slot the reads split on waits for more reads');
 const w2=w.map(r=>({...r,board:Array(13).fill(0)}));const v2=S.vote(w2,null);
 ok(v2&&v2.turn===null&&v2.turnSeen===false&&v2.scores[0]===null,'nothing shown yet: turn and score seen once each are left unknown');
 ok(S.vote([[0,1,2],[0,1,3],[0,2,3],[0,1,2,3],[0,1,2,4]].map(hd),null)===null,'nothing shown yet: a hand the reads contradict waits')}
res.forEach(x=>console.log(x));const bad=res.filter(x=>x.startsWith('FAIL')).length;console.log(bad?bad+' failed':'all '+res.length+' vote checks passed');process.exit(bad?1:0);
