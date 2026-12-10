// Portau screen reader. Runs entirely in the browser on a canvas frame.
// Geometry is measured on a reference game area of 2000x1152 (Warframe windowed, title bar removed).
// The table is centred and scales with the window height; the PLAYING/WAITING labels are anchored left.
const PortauScan=(()=>{
const REF={H:1152,CX:1000,
  house:{cx:[760,921,1083,1243],cy:325,w:110,h:106},
  mine:{cx:[745,915,1083,1250],cy:924,w:178,h:236},
  board:{x0:168,pitch:138.2,cy:559,w:122,h:116},
  status:{top:[90,270,195,300],bot:[90,1034,195,1064]}};
const RANKS=['A','2','3','4','5','6','7','8','9','10','J','Q','K','Joker'];
const GW=12,GH=16;   // glyph feature size
// ---------- pixels ----------
function frame(src){const w=src.videoWidth||src.naturalWidth||src.width,h=src.videoHeight||src.naturalHeight||src.height;
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(src,0,0);
  return {W:w,H:h,d:x.getImageData(0,0,w,h).data,canvas:c}}
const px=(f,x,y)=>{x=Math.max(0,Math.min(f.W-1,x|0));y=Math.max(0,Math.min(f.H-1,y|0));const i=(y*f.W+x)*4;return [f.d[i],f.d[i+1],f.d[i+2]]};
const isWhite=([r,g,b])=>{const mn=Math.min(r,g,b),mx=Math.max(r,g,b);return mn>165&&mx-mn<70};
const isInk=([r,g,b])=>{const mn=Math.min(r,g,b),mx=Math.max(r,g,b);return mn<140||mx-mn>80};
// Game area: drop a light window title bar at the top, if any.
function gameArea(f){let top=0;
  for(let y=0;y<Math.min(80,f.H);y++){let light=0;for(let x=0;x<f.W;x+=8){const p=px(f,x,y);if(Math.min(...p)>190)light++}
    if(light>f.W/8*0.85)top=y+1;else if(y>top+2)break}
  return {x:0,y:top,w:f.W,h:f.H-top}}
function mapper(g){const k=g.h/REF.H;return {k,
  c:(xr,yr)=>[g.x+g.w/2+(xr-REF.CX)*k,g.y+yr*k],     // centred table
  l:(xr,yr)=>[g.x+xr*k,g.y+yr*k]}}                    // left-anchored HUD
// ---------- card finding ----------
function whiteFrac(f,x0,y0,x1,y1){let n=0,t=0;const s=Math.max(1,Math.round((x1-x0)/40));
  for(let y=y0;y<y1;y+=s)for(let x=x0;x<x1;x+=s){t++;if(isWhite(px(f,x,y)))n++}return t?n/t:0}
// Tight box of the white card around an expected centre.
function cardBox(f,cx,cy,w,h){const x0=cx-w*0.8,x1=cx+w*0.8,y0=cy-h*0.75,y1=cy+h*0.75;
  const step=Math.max(1,Math.round(w/60));const cols=[],rows=[];
  for(let x=x0;x<x1;x+=step){let n=0;for(let y=y0;y<y1;y+=step)if(isWhite(px(f,x,y)))n++;cols.push([x,n])}
  for(let y=y0;y<y1;y+=step){let n=0;for(let x=x0;x<x1;x+=step)if(isWhite(px(f,x,y)))n++;rows.push([y,n])}
  const cMax=Math.max(...cols.map(c=>c[1])),rMax=Math.max(...rows.map(r=>r[1]));
  const cs=cols.filter(c=>c[1]>cMax*0.35),rs=rows.filter(r=>r[1]>rMax*0.35);
  if(!cs.length||!rs.length)return null;
  // keep the run of columns nearest the centre, so a neighbouring card is not swallowed
  let bx0=cs[0][0],bx1=cs[cs.length-1][0];
  const near=cs.reduce((a,c)=>Math.abs(c[0]-cx)<Math.abs(a[0]-cx)?c:a);
  bx0=near[0];bx1=near[0];
  for(const [x] of cs){if(x<near[0]&&near[0]-x<=w*0.62)bx0=Math.min(bx0,x);if(x>near[0]&&x-near[0]<=w*0.62)bx1=Math.max(bx1,x)}
  return {x:bx0,y:rs[0][0],w:bx1-bx0,h:rs[rs.length-1][0]-rs[0][0]}}
// Rank glyph: the topmost coloured mark printed in the card's upper-left area.
// Marks are found from strongly coloured pixels (so faint anti-aliasing cannot join them to the card edge),
// nearby pieces are joined (thin strokes of an A), and anything touching the search window's border is
// treated as table or card edge and ignored.
function glyph(f,cx,cy,w,h,win){
  const X0=Math.round(win?win[0]:cx-w*0.66),X1=Math.round(win?win[2]:cx-w*0.02),Y0=Math.round(win?win[1]:cy-h*0.66),Y1=Math.round(win?win[3]:cy-h*0.02);
  const s=Math.max(1,Math.round(w/150)),GWd=Math.ceil((X1-X0)/s),GHt=Math.ceil((Y1-Y0)/s);
  const strong=new Uint8Array(GWd*GHt),loose=new Uint8Array(GWd*GHt);
  for(let y=0;y<GHt;y++)for(let x=0;x<GWd;x++){const p=px(f,X0+x*s,Y0+y*s),mn=Math.min(...p),mx=Math.max(...p),i=y*GWd+x;
    loose[i]=isWhite(p)?0:1;strong[i]=(mx-mn>55||mx<120)?1:0}
  // components of strong ink (8-connected)
  const lab=new Int32Array(GWd*GHt).fill(-1);let comps=[];
  for(let i=0;i<strong.length;i++){if(!strong[i]||lab[i]>=0)continue;const q=[i],id=comps.length;lab[i]=id;const c={x0:1e9,x1:-1,y0:1e9,y1:-1,edge:false,ids:[id]};
    while(q.length){const j=q.pop(),x=j%GWd,y=(j/GWd)|0;c.x0=Math.min(c.x0,x);c.x1=Math.max(c.x1,x);c.y0=Math.min(c.y0,y);c.y1=Math.max(c.y1,y);
      if(x===0||y===0||x===GWd-1||y===GHt-1)c.edge=true;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=GWd||ny>=GHt)continue;const k=ny*GWd+nx;if(strong[k]&&lab[k]<0){lab[k]=id;q.push(k)}}}
    comps.push(c)}
  // join pieces closer than a small gap
  const gap=Math.max(1,Math.round(h*0.012/s));let merged=true;
  comps=comps.filter(c=>!c.edge);
  while(merged){merged=false;
    for(let i=0;i<comps.length&&!merged;i++)for(let j=i+1;j<comps.length&&!merged;j++){const A=comps[i],B=comps[j];
      if(A.x0-gap<=B.x1&&B.x0-gap<=A.x1&&A.y0-gap<=B.y1&&B.y0-gap<=A.y1&&Math.max(A.y1,B.y1)-Math.min(A.y0,B.y0)+1<=h*0.175/s){
        comps[i]={x0:Math.min(A.x0,B.x0),x1:Math.max(A.x1,B.x1),y0:Math.min(A.y0,B.y0),y1:Math.max(A.y1,B.y1),ids:A.ids.concat(B.ids)};comps.splice(j,1);merged=true}}}
  const minH=h*0.09/s,maxH=h*0.2/s;
  const ok=comps.filter(c=>c.y1-c.y0+1>=minH&&c.y1-c.y0+1<=maxH&&(c.x1-c.x0+1)<=w*0.22/s).sort((a,b)=>a.y0-b.y0);
  if(!ok.length)return null;
  const top=ok[0].y0,cand=ok.filter(c=>c.y0<=top+(ok[0].y1-ok[0].y0)*0.5).sort((a,b)=>a.x0-b.x0);const g=cand[0];
  const parts=[g];for(const c of ok)if(c!==g&&c.x0>g.x1&&c.x0-g.x1<(g.y1-g.y0)*0.6&&Math.abs(c.y0-g.y0)<(g.y1-g.y0)*0.4)parts.push(c);
  const bx0=Math.min(...parts.map(c=>c.x0)),bx1=Math.max(...parts.map(c=>c.x1)),by0=Math.min(...parts.map(c=>c.y0)),by1=Math.max(...parts.map(c=>c.y1));
  const out=new Array(GW*GH).fill(0),bw=bx1-bx0+1,bh=by1-by0+1;
  for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){let sum=0,n=0;
    for(let y=by0+Math.floor(gy*bh/GH);y<=by0+Math.max(Math.floor(gy*bh/GH),Math.ceil((gy+1)*bh/GH)-1);y++)
      for(let x=bx0+Math.floor(gx*bw/GW);x<=bx0+Math.max(Math.floor(gx*bw/GW),Math.ceil((gx+1)*bw/GW)-1);x++){n++;sum+=loose[y*GWd+x]}
    out[gy*GW+gx]=n?sum/n:0}
  return {v:out,aspect:bw/bh,box:{x:X0+bx0*s,y:Y0+by0*s,w:bw*s,h:bh*s}}}
function textFeat(f,box){// white HUD text in a box -> 32x8 feature
  const [x0,y0,x1,y1]=box,o=[];for(let gy=0;gy<8;gy++)for(let gx=0;gx<32;gx++){let s=0,n=0;
    for(let y=y0+gy*(y1-y0)/8;y<y0+(gy+1)*(y1-y0)/8;y+=1)for(let x=x0+gx*(x1-x0)/32;x<x0+(gx+1)*(x1-x0)/32;x+=1){n++;if(Math.min(...px(f,x,y))>200)s++}
    o.push(n?s/n:0)}return o}
const dist=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);return s/a.length};
// glyph distance: blurred, best over one-cell shifts, so small tilts and size changes matter less
function blur(v){const o=new Array(GW*GH).fill(0);for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){let s=0,n=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=GW||Y>=GH)continue;const wt=(dx||dy)?1:2;s+=v[Y*GW+X]*wt;n+=wt}
  o[y*GW+x]=s/n}return o}
function gdist(a,b){const A=a.bv||(a.bv=blur(a.v)),B=b.bv||(b.bv=blur(b.v));let best=1e9;
  for(let sy=-1;sy<=1;sy++)for(let sx=-1;sx<=1;sx++){let s=0,n=0;for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){const X=x+sx,Y=y+sy;if(X<0||Y<0||X>=GW||Y>=GH)continue;s+=Math.abs(A[y*GW+x]-B[Y*GW+X]);n++}
    best=Math.min(best,s/n)}
  return best+Math.abs(Math.log((a.aspect||1)/(b.aspect||1)))*0.08}
// Nearest learned shape. Accepted when it is close (under 0.24) and clearly closer than any other rank.
function classify(g,lib){if(!g||!lib.length)return {rank:null,d:1,margin:0};const byRank={};
  for(const t of lib){const d=gdist(g,t);if(!(t.r in byRank)||d<byRank[t.r])byRank[t.r]=d}
  const order=Object.entries(byRank).sort((a,b)=>a[1]-b[1]);const [r,d]=order[0],second=order[1]?order[1][1]:1;
  const ok=d<0.24&&second-d>0.04;return {rank:ok?+r:null,guess:+r,d,margin:second-d}}
// ---------- full read ----------
function read(src,lib,textLib){const f=src.d?src:frame(src);const g=gameArea(f),M=mapper(g),k=M.k;
  const res={board:[],hands:[[],[]],turn:null,boxes:[],game:g};
  // board
  for(let i=0;i<13;i++){const [cx,cy]=M.c(REF.board.x0+i*REF.board.pitch,REF.board.cy);const w=REF.board.w*k,h=REF.board.h*k;
    const wf=whiteFrac(f,cx-w*0.32,cy-h*0.3,cx+w*0.32,cy+h*0.3);let state=0,box=null,gl=null,cl=null;
    if(wf>0.45){state=1;box=cardBox(f,cx,cy,w,h);gl=box&&glyph(f,box.x+box.w/2,box.y+box.h/2,box.w,box.h);cl=classify(gl,lib.filter(t=>t.r===i||t.r===13));if(cl.rank===13)state=2}
    res.board.push(state);res.boxes.push({kind:'slot',i,cx,cy,w,h,box,state,glyph:gl,cl,wf})}
  // hands: 0 = you (bottom), 1 = House (top)
  for(const [p,H] of [[0,REF.mine],[1,REF.house]])H.cx.forEach((xr,j)=>{const [cx,cy]=M.c(xr,H.cy);const w=H.w*k,h=H.h*k;
    const wf=whiteFrac(f,cx-w*0.35,cy-h*0.35,cx+w*0.35,cy+h*0.35);
    if(wf<0.3){res.boxes.push({kind:'hand',p,j,cx,cy,w,h,empty:true});return}
    let gl;
    if(p===1){// House cards stand apart: box the card, then look only inside its corner
      const cb=cardBox(f,cx,cy,w,h);gl=cb&&glyph(f,cx,cy,w,h,[cb.x-cb.w*0.04,cb.y-cb.h*0.05,cb.x+cb.w*0.3,cb.y+cb.h*0.32])}
    if(!gl)gl=glyph(f,cx,cy,w,h);
    const box=gl&&gl.box;const cl=classify(gl,lib);
    res.hands[p].push(cl.rank);res.boxes.push({kind:'hand',p,j,cx,cy,w,h,box,glyph:gl,cl})});
  // whose turn: the side whose label reads PLAYING
  if(textLib?.PLAYING){const sc={};for(const side of ['top','bot']){const b=REF.status[side];const [x0,y0]=M.l(b[0],b[1]),[x1,y1]=M.l(b[2],b[3]);
      const tf=textFeat(f,[x0,y0,x1,y1]);sc[side]=dist(tf,textLib.PLAYING)-(textLib.WAITING?dist(tf,textLib.WAITING):0)}
    res.turn=sc.bot<sc.top?0:1;res.turnScore=sc}
  return res}
function statusFeats(src){const f=src.d?src:frame(src);const g=gameArea(f),M=mapper(g);const o={};
  for(const side of ['top','bot']){const b=REF.status[side];const [x0,y0]=M.l(b[0],b[1]),[x1,y1]=M.l(b[2],b[3]);o[side]=textFeat(f,[x0,y0,x1,y1])}return o}
return {read,frame,statusFeats,gdist,RANKS,REF};
})();
if(typeof module!=='undefined')module.exports=PortauScan;
