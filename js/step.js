// What happened between two reads of the game. A read can come after several steps (a trade and a play between two live
// reads; your play and the House's whole turn between two uploaded screenshots), so each side's plays, single trades and
// Trade All are worked out together from the board, both hands and the scores.
// a, b: {b,h:[[ranks],[ranks]],sc,turn}; hands as full lists (a hand that is not 4 known cards is not used as evidence).
// o: {tc,cap,ac}. Returns null when the scores and hands do not prove one, else
//   {plays:[{p,c,s,cap}] in order, trades:[n,n] single trades per side, gone:[[ranks],[ranks]] cards known to be discarded,
//    all:[bool,bool] Trade All used, open: the side now to move made its trades this turn (it has not played yet)}
function stepOf(a,b,o){
  const land=[];for(let i=0;i<13;i++){if(!a.b[i]&&b.b[i])land.push({s:i,c:b.b[i]===2?13:i,cap:false});
    else if(a.b[i]===2&&b.b[i]===1)land.push({s:i,c:i,cap:true});else if(a.b[i]!==b.b[i])return null}
  if(land.length>3)return null;
  const cnt=l=>{const c=Array(14).fill(0);for(const r of l)c[r]++;return c},known=[0,1].map(p=>a.h[p].length===4&&b.h[p].length===4);
  const orders=l=>l.length<2?[l]:l.flatMap((x,i)=>orders(l.filter((_,j)=>j!==i)).map(r=>[x,...r]));
  let best=null;
  // turns that ended: as many as cards landed, plus up to 2 ended by Trade All; the side to move says odd or even
  for(let m=land.length;m<=land.length+2&&m<=3;m++){if(((a.turn+m)%2)!==b.turn)continue;
    for(const ord of orders(land))for(let mask=0;mask<1<<m;mask++){   // mask: which turns ended with Trade All
      let alls=0;for(let i=0;i<m;i++)alls+=mask>>i&1;if(m-alls!==land.length)continue;
      const r=tryStep(ord,m,mask);if(r&&(!best||r.cost<best.cost))best=r}}
  return best;
  function tryStep(ord,m,mask){const bd=a.b.slice(),gain=[0,0],plays=[],all=[false,false],old=a.h.map(cnt),from=[0,0];let k=0;
    for(let i=0;i<m;i++){const p=(a.turn+i)%2;
      if(mask>>i&1){// only with no playable card (its hand is known as long as it has not drawn since)
        if(all[p]||!known[p]||plays.some(x=>x.p===p)||movesFor(bd,old[p],0).length)return null;all[p]=true;gain[p]-=o.ac;continue}
      const x=ord[k++];gain[p]+=x.cap?o.cap:slotPts(bd,x.s);bd[x.s]=x.cap?1:b.b[x.s];plays.push({p,...x});
      if(old[p][x.c]>0&&!all[p])old[p][x.c]--;else from[p]++;   // from: played a card it was not seen holding
      if(x.cap)old[p][13]++}
    const trades=[0,0],gone=[[],[]];let cost=m*10;
    for(const p of [0,1]){const T=(gain[p]-(b.sc[p]-a.sc[p]))/o.tc,mine=[...Array(m).keys()].some(i=>(a.turn+i)%2===p),turns=[...Array(m+1).keys()].filter(i=>(a.turn+i)%2===p).length;
      if(!Number.isInteger(T)||T<0||T>4*turns)return null;
      const c=known[p]?old[p].map((n,r)=>all[p]?n:Math.max(0,n-cnt(b.h[p])[r])):null;
      if(c)c.forEach((n,r)=>{for(let j=0;j<n;j++)gone[p].push(r)});
      if(all[p]){trades[p]=T;continue}
      const plain=plays.filter(x=>x.p===p).length;   // each play draws one card, which it may play next time
      if(known[p]){if(gone[p].length>T||from[p]>T+Math.max(0,plain-1))return null;
        // trades need a trace: a card that left the hand, or a play from a card it was not seen holding (a score that is
        // read late would otherwise look like trades)
        if(T&&!gone[p].length&&!from[p])return null;if(T-gone[p].length>1)return null}
      else if(T)return null;
      trades[p]=T;cost+=T-gone[p].length+(mine?0:.1)}
    return {plays,trades,gone,all,cost,open:trades[b.turn]>0&&![...Array(m).keys()].some(i=>(a.turn+i)%2===b.turn)}}}
if(typeof module!=='undefined')module.exports={stepOf};
