// Trades made in the game and seen only on screen (replays a logged match). Needs Playwright: node tests/scan-trades.js
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+require('path').resolve(__dirname,'..','index.html'));await p.evaluate(()=>localStorage.clear());await p.reload();
const B=(...i)=>{const x=Array(13).fill(0);i.forEach(k=>x[k]=1);return x};
const apply=async r=>{await p.evaluate(r=>PortauApp.apply(r,{src:'test'}),r);await p.waitForTimeout(3500)};
const state=()=>p.evaluate(()=>({fr:JSON.parse(localStorage.getItem('portau_state_v1')).fr,disc:JSON.parse(localStorage.getItem('portau_state_v1')).disc,
  verdict:document.getElementById('verdict').innerText.split('\n')[0],opts:[...document.querySelectorAll('#out tr')].slice(1,6).map(t=>t.innerText.replace(/\s+/g,' ').trim())}));
const res=[];const ok=(c,m)=>res.push((c?'ok   ':'FAIL ')+m);
// bug 2: entry 39 -> 40, a 2 traded and a 2 drawn back (hand looks the same, score 9 -> 8)
const b39=B(3,5,7,8,12);
await apply({board:b39,hands:[[1,1,9,11],[2,3,6,8]],turn:0,scores:[9,6]});
let s=await state();console.log('39:',s.verdict,'|',s.opts[0]);
await apply({board:b39,hands:[[1,1,9,11],[2,3,6,8]],turn:0,scores:[8,6]});
s=await state();console.log('40:',s.verdict,'| fr',JSON.stringify(s.fr),'| disc 2:',s.disc[1]);s.opts.forEach(o=>console.log('     ',o));
ok(JSON.stringify(s.fr[0])==='[1]','same-rank trade: one 2 marked as drawn this turn');
ok(s.disc[1]===1,'the traded 2 counted as discarded');
ok(!s.opts.some(o=>/Trade your 2(?! \(not the one just drawn)/.test(o)),'any "Trade your 2" says which 2');
// bug 1: entry 42 -> 43 -> 44: 2 traded for A, then K traded for 7 (dead): 7 must not be offered for trading
const b42=B(3,5,6,7,8,11,12);
await p.evaluate(()=>document.getElementById('reset').click());await p.waitForTimeout(300);
await apply({board:b42,hands:[[1,1,9,12],[2,3,8,8]],turn:0,scores:[12,13]});
await apply({board:b42,hands:[[0,1,9,12],[2,3,8,8]],turn:0,scores:[11,13]});
s=await state();console.log('43:',s.verdict,'| fr',JSON.stringify(s.fr));
ok(JSON.stringify(s.fr[0])==='[0]','A drawn by trading is marked');
await apply({board:b42,hands:[[0,1,6,9],[2,3,8,8]],turn:0,scores:[10,13]});
s=await state();console.log('44:',s.verdict,'| fr',JSON.stringify(s.fr));s.opts.forEach(o=>console.log('     ',o));
ok(JSON.stringify(s.fr[0].slice().sort())==='[0,6]','A and 7 both marked as drawn this turn');
ok(!s.opts.some(o=>/dead card \(7\)/.test(o))&&!/dead card \(7\)/.test(s.verdict),'the 7 just drawn is not offered for trading');
// a play is not mistaken for a trade; the next turn clears the marks
await apply({board:B(3,5,6,7,8,9,11,12),hands:[[0,1,6,10],[2,3,8,8]],turn:1,scores:[14,13]});
s=await state();ok(!s.fr[0].length&&!s.fr[1].length,'marks cleared when the turn passes');
const log=await p.evaluate(()=>PortauLog.exportObj().entries.map(e=>(e.events||[]).join('; ')+(e.drawn_this_turn?' | drawn: '+e.drawn_this_turn:'')).filter(Boolean));
console.log(log.join('\n'));
ok(log.some(l=>/drew the same rank back/.test(l)),'log records the same-rank trade');
console.log(res.join('\n'));console.log('errors',errs);await b.close()})();
