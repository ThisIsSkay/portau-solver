// Leaf features from the side to move (A) against the other side (B). Engine state format.
const E=require('../js/engine.js');const J=13;
function sideFeat(b,h,sc){let jk=h[J],dead=0,dup=0,live=0,cap=0;
  for(let r=0;r<13;r++){if(!h[r])continue;if(b[r]===1)dead+=h[r];else{live++;dup+=h[r]-1;if(b[r]===2)cap++}}
  let best=0,n7=0;
  for(let i=0;i<13;i++){if(b[i])continue;const pts=E.slotPts(b,i);if(h[i]||jk){if(pts>best)best=pts;if(pts===7)n7++}}
  return [jk,dead,dup,live,cap,best,n7,sc>=1?1:0]}
const NAMES=['lead','jkA','deadA','dupA','liveA','capA','bestA','n7A','tradeA','jkB','deadB','dupB','liveB','capB','bestB','n7B','tradeB','owedA','owedB','one'];
function feats(st,p){const A=p,B=1-p;
  return [st.sc[A]-st.sc[B],...sideFeat(st.b,st.h[A],st.sc[A]),...sideFeat(st.b,st.h[B],st.sc[B]),st.pd[A],st.pd[B],1]}
module.exports={feats,NAMES};
