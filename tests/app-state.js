// Page state and advice: deck count, discards, trades worked out from scans, Undo, stale answers, win chance with
// ties counted as a loss, unread House cards, greedy House. Needs Playwright: node tests/app-state.js
const {chromium}=require('playwright');const path=require('path');
const url='file://'+path.resolve(__dirname,'..','index.html');
// ranks are 0-based (A=0 … K=12, Joker 13). R/T/P: a turn of yours scanned (hand 2,2,10,K, 12 points), the same turn
// after trading a 2 for an A (11 points), and the next turn after you played the 10 and drew a J
const H=`window.state=()=>JSON.parse(localStorage.portau_state_v1);
window.set=(id,value)=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change'))};
window.scan=(hand,score,board='0001011110011',turn=0)=>PortauApp.apply({board:[...board].map(Number),hands:[hand,[2,3,8,8]],scores:[score,13],turn});
window.R=()=>scan([1,1,9,12],12);window.T=()=>scan([0,1,9,12],11);window.P=()=>scan([1,1,10,12],16,'0001011111011',1);
window.verdict=()=>document.getElementById('verdict').innerText.replace(/\\s+/g,' ');
window.opts=()=>[...document.querySelectorAll('#out tbody tr')].map(r=>r.cells[0].innerText);
window.row=t=>[...document.querySelectorAll('#out tbody tr')].find(r=>r.cells[0].innerText===t||r.cells[0].innerText.startsWith(t));`;
const cases={
 'tie counts as a loss: a forced draw on the House turn is 0% for you':async x=>{await x(()=>{set('ob','win0');set('tl1',0);
    PortauApp.apply({board:[...Array(12).fill(1),0],hands:[[1,1,9,12],[2,3,8,12]],scores:[15,13],turn:1})});return x(()=>/Your win chance: 0%/.test(verdict()))},
 'two unread House cards are both averaged (any two of 6,6,8 hold a 6)':async x=>{await x(()=>{set('cr',2);set('cj',0);set('tl0',0);set('tl1',0);
    PortauApp.apply({board:[...'0111101111111'].map(Number),hands:[[0,1,2,3],[4,6]],scores:[12,12],turn:0},{cards:[[0,1,2,3].map(r=>({r})),[4,6,null,null].map(r=>({r}))]})});
    await x(()=>{for(const r of [0,8,9,10,11,12])document.querySelector(`[data-adddc="${r}"]`).click()});
    return x(()=>/Win chance: 0%/.test(verdict())&&/with the cards shown/.test(row('A at A').innerText))},
 '"Did this" play with a deck count: the House can still trade from the 1 left':async x=>{await x(()=>{set('dn',2);R()});
    await x(()=>row('10 at 10').querySelector('button').click());return x(()=>state().dn===1&&opts().some(o=>o.startsWith('Trade')))},
 'scanned play draws from the deck count':async x=>{await x(()=>{set('dn',1);R()});await x(()=>P());return x(()=>state().dn===0)},
 'scanned Trade All: old hand discarded, 4 drawn':async x=>{await x(()=>set('dn',4));
    const a=(hand,turn)=>({board:[...Array(12).fill(1),0],hands:[hand,[4,5,6,7]],scores:[12,11],turn});
    await x(h=>PortauApp.apply(h),a([0,1,2,3],0));await x(h=>PortauApp.apply(h),a([8,9,10,11],1));
    return x(()=>state().dn===0&&state().disc.slice(0,4).join()==='1,1,1,1')},
 'scanned trade with discards going back into the deck leaves the count':async x=>{await x(()=>{set('rc',1);set('dn',1);R()});await x(()=>T());
    return x(()=>state().dn===1&&opts().some(o=>o.startsWith('Trade')))},
 'a rank traded away and drawn again is marked as drawn':async x=>{await x(()=>scan([1,4,9,12],12));await x(()=>scan([0,4,9,12],11));await x(()=>scan([0,1,4,12],10));
    return x(()=>state().fr[0].join()==='0,1'&&state().disc[1]===1&&state().disc[9]===1&&!opts().includes('Trade your 2'))},
 'scan after a "Did this" trade keeps the new card marked':async x=>{await x(()=>row('Trade your A').querySelector('button').click());
    await x(()=>{const s=state();PortauApp.apply({board:s.b,hands:[[1,4,8,13],s.h[1]],scores:[8,7],turn:0})});
    return x(()=>state().fr[0].join()==='1'&&!opts().includes('Trade your 2'))},
 'Undo restores the turn record too':async x=>{await x(()=>R());await x(()=>T());await x(()=>scan([0,1,10,12],15,'0001011111011',1));
    await x(()=>document.getElementById('undo').click());await x(()=>T());return x(()=>state().fr[0].join()==='0')},
 'a misread score that comes back undoes the trade worked out from it':async x=>{await x(()=>{set('tl0',1);set('dn',8);R()});await x(()=>T());await x(()=>R());
    return x(()=>{const s=state();return s.tl[0]===1&&s.dn===8&&s.disc[1]===0})},
 'edits made by hand during the turn survive the next scan':async x=>{await x(()=>R());await x(()=>{set('tl0',1);set('dn',4);document.querySelector('[data-adddc="4"]').click()});
    await x(()=>T());return x(()=>{const s=state();return s.tl[0]===0&&s.dn===3&&s.disc[4]===1&&s.disc[1]===1})},
 'starting score not read: the first score read starts the turn':async x=>{await x(()=>document.getElementById('reset').click());await x(()=>scan([1,1,9,12],null));
    await x(()=>R());await x(()=>T());return x(()=>state().fr[0].join()==='0'&&state().disc[1]===1)},
 'an answer for an older board is ignored':async x=>x(()=>{const r=row('5 at 5');document.querySelector('[data-slot="4"]').click();r.querySelector('button').click();
    const s=state();return s.sc[0]===9&&s.turn===0&&s.h[0].includes(4)}),
 'greedy House: its likely move is its highest-scoring play':async x=>{await x(()=>{set('hm','greedy');set('ob','points');set('tl0',0);set('tl1',1);
    PortauApp.apply({board:[...'0111110111111'].map(Number),hands:[[4,5,7,8],[0,1,2,3]],scores:[12,12],turn:1})});return x(()=>/likely move: play A at A/.test(verdict()))},
 'the play that fills the last slot shows no reply':async x=>{await x(()=>{set('tl0',0);set('tl1',0);
    PortauApp.apply({board:[0,...Array(12).fill(1)],hands:[[0,1,2,3],[13,4,5,6]],scores:[10,10],turn:1})});return x(()=>/game over/.test(row('Joker at A').innerText))},
 'no play with a trade possible: the advice is the trade you must make, never "Turn passes"':async x=>{await x(()=>{set('ac','2');
    PortauApp.apply({board:[...Array(12).fill(1),0],hands:[[0,1,2,3],[4,5,6,7]],scores:[1,3],turn:0})});
    return x(()=>/No play, so you must trade: trade a dead card/.test(verdict())&&/if not, trade again while you can/.test(verdict())&&!opts().includes('Turn passes')&&opts().length===1)},
 'no play and no trade possible (0 points): the turn passes':async x=>{await x(()=>{set('ac','1');
    PortauApp.apply({board:[...Array(12).fill(1),0],hands:[[0,1,2,3],[4,5,6,7]],scores:[0,3],turn:0})});
    return x(()=>/No play and no trade possible: your turn passes/.test(verdict())&&opts().join()==='Turn passes'&&/no single trades at 0 points/.test(document.getElementById('out').innerText))},
 'no play and 0 points: Trade All & End Turn is the only option':async x=>{await x(()=>PortauApp.apply({board:[...Array(12).fill(1),0],hands:[[0,1,2,3],[4,5,6,7]],scores:[0,3],turn:0}));
    return x(()=>opts().join()==='Trade All & End Turn')},
 'one screenshot per turn: the House traded a 4, drew a Joker and played it (a real turn)':async x=>{await x(()=>{set('dn',40);PortauApp.apply({board:[...'1011101110000'].map(Number),hands:[[1,5,6,9],[0,3,10,11]],scores:[16,8],turn:0})});await x(()=>set('dn',40));
    await x(()=>PortauApp.apply({board:[...'1111121110000'].map(Number),hands:[[5,6,9,11],[0,7,10,11]],scores:[23,14],turn:0}));return x(()=>state().disc.join('')==='00010000000000'&&state().dn===37)},
 'Trade All after four single trades, as in a logged match':async x=>{const b='1112011111111',a=(y,s,t)=>x(([b,y,s,t])=>PortauApp.apply({board:[...b].map(Number),hands:[y,[3,8,10,13]],scores:[s,16],turn:t}),[b,y,s,t]);
    await a([0,6,12,12],21,0);await a([2,6,12,12],20,0);const o=await x(()=>opts().includes('Trade All & End Turn'));await a([5,6,8,9],17,0);await a([3,3,4,13],17,1);
    return o&&x(()=>state().disc.reduce((p,q)=>p+q)===8&&state().disc[0]===1&&state().disc[12]===2)},
 'the next match starts with no discards, also without New game':async x=>{await x(()=>R());await x(()=>T());const had=await x(()=>state().disc[1]===1);
    await x(()=>PortauApp.apply({board:[0,0,0,0,1,...Array(8).fill(0)],hands:[[0,1,2,3],[5,6,7,8]],scores:[0,0],turn:0}));return had&&x(()=>state().disc.every(v=>!v))},
 'a score corrected by hand is not taken for trades at the next scan':async x=>{await x(()=>R());await x(()=>set('s0',10));await x(()=>scan([1,1,9,12],10));
    return x(()=>!state().fr[0].length&&state().disc.every(v=>!v))},
 'a card first unread, then a trade: only the card drawn by the trade is marked':async x=>{await x(()=>scan([1,9,12],12));await x(()=>scan([1,4,9,12],12));await x(()=>scan([4,5,9,12],11));
    return x(()=>state().fr[0].join()==='5'&&state().disc[1]===1)},
 'new game: asks for the cards instead of advising a trade':async x=>{await x(()=>document.getElementById('reset').click());return x(()=>/Add your cards/.test(verdict())&&!opts().length)},
 'nothing to play among 3 cards entered: asks for the missing one':async x=>{await x(()=>PortauApp.apply({board:[...Array(12).fill(1),0],hands:[[0,1,2],[3,4,5,6]],scores:[3,3],turn:0}));
    return x(()=>/Add your missing card first/.test(verdict()))},
 'Undo after a turn change undoes the turn change':async x=>{await x(()=>R());await x(()=>T());await x(()=>document.getElementById('tHouse').click());
    await x(()=>document.getElementById('undo').click());return x(()=>state().turn===0&&state().sc[0]===11)},
};
(async()=>{const b=await chromium.launch();let fails=0;
  for(const [name,fn] of Object.entries(cases)){const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.goto(url);await p.evaluate(()=>localStorage.clear());await p.reload();await p.evaluate(H);
    const settle=async()=>{await p.waitForTimeout(30);await p.waitForFunction(()=>!document.getElementById('verdict').classList.contains('busy'),null,{timeout:30000})};
    const x=async(f,a)=>{const v=await p.evaluate(f,a);await settle();return v};
    await x(()=>set('dp',2));
    let good=false;try{good=await fn(x)}catch(e){errs.push(e.message.split('\n')[0])}
    good=good&&!errs.length;if(!good)fails++;console.log((good?'ok   ':'FAIL ')+name+(errs.length?' | '+errs.join('; '):''));await p.close()}
  await b.close();process.exit(fails?1:0)})();
