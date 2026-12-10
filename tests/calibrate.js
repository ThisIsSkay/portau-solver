// Measures how the final lead differs from the leaf's estimate (lead + 3 per Joker held), by empty slots left,
// over simulated games. Prints the CAL table used by the 'win' objective in js/engine.js.
// Run: node tests/calibrate.js [games]
// Simulated play: both sides take the play that scores most (ties broken by chance); with no play, trade one card
// while score >= 1, else Trade All; 56-card deck (4 per rank, 4 Jokers), discards leave the game.
const E=require('../js/engine.js');
let seed=12345;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
const games=+process.argv[2]||40000,jb=3,acc=Array.from({length:14},()=>[]);
for(let g=0;g<games;g++){
  const deck=[];for(let r=0;r<13;r++)for(let k=0;k<4;k++)deck.push(r);for(let k=0;k<4;k++)deck.push(13);
  for(let i=deck.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
  const b=Array(13).fill(0);let seedCard;do{seedCard=deck.pop();if(seedCard===13)deck.unshift(13)}while(seedCard===13);b[seedCard]=1;
  const h=[[],[]];for(let k=0;k<4;k++){h[0].push(deck.pop());h[1].push(deck.pop())}
  const sc=[0,0],rec=[];let p=rnd()<.5?0:1,passes=0,turns=0;
  while(!E.full(b)&&passes<2&&turns++<400){
    const cnt=x=>{const c=Array(14).fill(0);x.forEach(r=>c[r]++);return c};
    rec.push([E.empties(b),p,sc[p]-sc[1-p]+jb*(cnt(h[p])[13]-cnt(h[1-p])[13])]);
    let ms=E.movesFor(b,cnt(h[p]),0);
    if(!ms.length&&sc[p]>=1&&deck.length){const i=h[p].findIndex(c=>c!==13);h[p].splice(i,1);sc[p]--;h[p].push(deck.pop());ms=E.movesFor(b,cnt(h[p]),0)}
    if(!ms.length){if(deck.length){h[p]=[];while(h[p].length<4&&deck.length)h[p].push(deck.pop());passes=0}else passes++;p=1-p;continue}
    const top=ms.filter(m=>m.pts===ms[0].pts),m=top[Math.floor(rnd()*top.length)];
    h[p].splice(h[p].indexOf(m.c),1);sc[p]+=m.pts;passes=0;
    if(m.cap){h[p].push(13);b[m.s]=1}else{b[m.s]=m.c===13?2:1;if(deck.length)h[p].push(deck.pop())}
    p=1-p}
  for(const [e,q,x] of rec)acc[e].push(sc[q]-sc[1-q]-x)}
const mu=[0],sd=[1];
for(let e=1;e<14;e++){const a=acc[e];if(a.length<50){mu.push(mu[e-1]);sd.push(sd[e-1]);continue}
  const m=a.reduce((x,y)=>x+y,0)/a.length,v=a.reduce((x,y)=>x+(y-m)**2,0)/a.length;mu.push(+m.toFixed(2));sd.push(+Math.sqrt(v).toFixed(2))}
console.log(JSON.stringify({mu,sd}));
