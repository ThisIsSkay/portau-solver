// Engine contracts at the edges of a match. Imported by tests/run.js.
const assert = require('node:assert/strict');
const engine = require('../js/engine');
const zero = () => Array(14).fill(0);
const options = {endRule:'either',cap:1, obj:'points', jb:0, tc:1, tradeDepth:2, allCost:0, tie:0.5};
const hands = [zero(), zero()];
hands[0][13] = 3;
hands[0][5] = 1;
const state = {b:Array(13).fill(0), h:hands, dk:zero(), dn:0, pd:[0,0], tl:[4,4], sc:[0,2], passes:0};
state.b[5] = 2;
state.b[4] = 1;
const moves = engine.movesFor(state.b, hands[0], 1);
assert.equal(moves.filter(m => m.c === 13).length, 11);
assert(moves.every(m => m.c !== 13 || state.b[m.s] === 0));
const capture = moves.find(m => m.cap);
for (const pts of [0,1]) {
  const last = zero();
  last[5] = 1;
  const next = engine.apply({...state, h:[last,zero()]}, 0, {...capture, pts});
  assert.deepEqual(next.pd, [0,0]);
  assert.equal(next.h[0][13], 1);
  assert.equal(next.b[5], 1);
  assert.equal(next.sc[0], pts);
}
assert.equal(engine.canTrade(state, 0, options), false);
assert.equal(engine.canTrade({...state, sc:[3,0]}, 0, options), false);
assert.equal(engine.canTradeAll(state, 0, options), false);
assert.deepEqual(engine.tradeChoices({...state, el:zero()}), []);
const stock = zero();
stock[4] = 3;
stock[13] = 1;
const funded = {...state, dk:stock, dn:4, sc:[3,2]};
const known = engine.rootOptions(funded, 1, options).find(x => x.c === 5);
assert.equal(known.hit, 0.25);
stock[5] = 1;
const replacement = engine.take(engine.discard(funded, 0, 5, options), 0, 5);
assert(!engine.tradeChoices(replacement).includes(5), 'a replacement is ineligible when initial eligibility was implicit');
for (const terminal of [{...funded,b:Array(13).fill(1)}, {...funded,passes:2}]) {
  assert.deepEqual(engine.optionKeys(terminal, options), []);
  assert.deepEqual(engine.rootOptions(terminal, 1, options), []);
  assert.deepEqual(engine.rootMoves(terminal, 1, options), []);
}
console.log('ok   terminal states, Joker legality, last-card capture, eligibility and exact draw odds');
const noPoints = {...funded,sc:[0,0]};
assert(engine.canTradeAll(noPoints,0,{...options,allCost:0}));
assert.equal(engine.canTradeAll(noPoints,0,{...options,allCost:0,allowAllAtZero:false}),false);
assert(engine.canTradeAll(funded,0,{...options,allCost:0,allowAllAtZero:false}));
assert.equal(engine.canTradeAll(noPoints,0,{...options,allCost:1,allowAllAtZero:true}),false);
// With a nonlinear win leaf, average the two final probabilities.
const lateBoard = Array(13).fill(1);
lateBoard[0] = lateBoard[1] = 0;
const lateHands = [zero(), zero()];
lateHands[0][0] = lateHands[1][1] = 1;
const lastTwo = zero();
lastTwo[3] = lastTwo[13] = 1;
const late = {b:lateBoard, h:lateHands, dk:lastTwo, dn:2, pd:[0,0], sc:[5,0], tl:[0,0], passes:0};
const win = {...options,obj:'win',jb:3,tradeDepth:0};
const reference = require('./reference').rootOptions(late,1,win);
assert(Math.abs(engine.rootOptions(late,1,win)[0].v-reference.p0_0)<1e-12);
const fullWithJoker = {...funded, b:Array(13).fill(1)};
fullWithJoker.b[5] = 2;
for (const endRule of ['either','board','passes']) {
  const rule = {...options,endRule};
  assert.equal(engine.optionKeys(fullWithJoker,rule).includes('p5_5'),endRule==='passes');
  assert.equal(engine.rootMoves({...funded,passes:2},1,rule).length>0,endRule==='board');
  const stuck = {...funded,h:[zero(),zero()],dn:0,passes:1};
  const end = engine.rootOptions(stuck,1,rule).find(o=>o.key==='end');
  assert.equal(end.endsGame,endRule!=='board');
}
