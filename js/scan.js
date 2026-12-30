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
const GW=16,GH=20;   // glyph feature size (ink darkness, 16 x 20 cells)
// ---------- pixels ----------
// scale: shrink to this scale first (live scan of a very large window: the reader does not need more, and reads faster)
function frame(src,scale=1){const w=Math.round((src.videoWidth||src.naturalWidth||src.width)*scale),h=Math.round((src.videoHeight||src.naturalHeight||src.height)*scale);
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(src,0,0,w,h);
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
// lo: darkest channel that still counts as card face (cards at the table's ends are drawn in shade)
function whiteFrac(f,x0,y0,x1,y1,lo=165){let n=0,t=0;const s=Math.max(1,Math.round((x1-x0)/40));
  for(let y=y0;y<y1;y+=s)for(let x=x0;x<x1;x+=s){t++;const p=px(f,x,y),mn=Math.min(...p);if(mn>lo&&Math.max(...p)-mn<70)n++}return t?n/t:0}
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
// Rank mark in a card corner. A second pass with a looser ink test catches marks washed out by the playable glow.
function glyph(f,cx,cy,w,h,win){return glyph0(f,cx,cy,w,h,win,false)||glyph0(f,cx,cy,w,h,win,true)}
function glyph0(f,cx,cy,w,h,win,soft){
  const X0=Math.round(win?win[0]:cx-w*0.66),X1=Math.round(win?win[2]:cx-w*0.02),Y0=Math.round(win?win[1]:cy-h*0.66),Y1=Math.round(win?win[3]:cy-h*0.02);
  const s=1,GWd=Math.ceil((X1-X0)/s),GHt=Math.ceil((Y1-Y0)/s);
  const strong=new Uint8Array(GWd*GHt),loose=new Uint8Array(GWd*GHt);
  for(let y=0;y<GHt;y++)for(let x=0;x<GWd;x++){const p=px(f,X0+x*s,Y0+y*s),mn=Math.min(...p),mx=Math.max(...p),i=y*GWd+x;
    // the cyan glow around playable cards is bright and blue-green; rank ink is dark or strongly red/blue
    const glow=mn>140&&p[1]-p[0]>35&&p[2]-p[0]>35&&Math.abs(p[1]-p[2])<25;
    loose[i]=isWhite(p)||glow?0:1;strong[i]=!glow&&(soft?mn<135:(mx-mn>55||mx<120))?1:0}
  // components of strong ink (8-connected)
  const lab=new Int32Array(GWd*GHt).fill(-1);let comps=[];
  for(let i=0;i<strong.length;i++){if(!strong[i]||lab[i]>=0)continue;const q=[i],id=comps.length;lab[i]=id;const c={x0:1e9,x1:-1,y0:1e9,y1:-1,edge:false,ids:[id]};
    while(q.length){const j=q.pop(),x=j%GWd,y=(j/GWd)|0;c.x0=Math.min(c.x0,x);c.x1=Math.max(c.x1,x);c.y0=Math.min(c.y0,y);c.y1=Math.max(c.y1,y);
      if(x===0||y===0||x===GWd-1||y===GHt-1)c.edge=true;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=GWd||ny>=GHt)continue;const k=ny*GWd+nx;if(strong[k]&&lab[k]<0){lab[k]=id;q.push(k)}}}
    comps.push(c)}
  comps=comps.filter(c=>!c.edge);
  // When the game is drawn small the rank and the suit mark below it blur into one piece: cut it at its narrowest row.
  const minH0=h*0.09/s,maxH0=h*0.2/s;
  comps=comps.flatMap(c=>{const ch=c.y1-c.y0+1;if(ch<=maxH0||ch>maxH0*2.4)return [c];const id=c.ids[0];
    const cnt=[];for(let y=c.y0;y<=c.y1;y++){let n=0;for(let x=c.x0;x<=c.x1;x++)if(lab[y*GWd+x]===id)n++;cnt.push(n)}
    // narrowest row, preferring a cut that leaves a suit-sized piece (about a third of the height) below
    let cut=-1,lo=1e9,best=1e9;for(let y=Math.ceil(minH0);y<Math.min(ch-1,Math.floor(maxH0)+1);y++){
      const sc=cnt[y]+10*Math.abs((ch-y-1)/ch-0.3);if(sc<best){best=sc;lo=cnt[y];cut=y}}
    // no clear neck: the rank is about the top 70% of rank + suit, so cut there; a wrong cut just reads as unknown
    if(cut<0||lo>Math.max(2,(c.x1-c.x0+1)*0.4,Math.max(...cnt)*0.5))cut=Math.round(ch*0.7);
    const part=(ya,yb)=>{let x0=1e9,x1=-1;for(let y=ya;y<=yb;y++)for(let x=c.x0;x<=c.x1;x++)if(lab[y*GWd+x]===id){x0=Math.min(x0,x);x1=Math.max(x1,x)}
      return x1<0?null:{x0,x1,y0:ya,y1:yb,ids:[id],cut:true}};
    return [part(c.y0,c.y0+cut-1),part(c.y0+cut+1,c.y1)].filter(Boolean)});
  // join pieces closer than a small gap
  const gap=Math.max(h/s<60?3:h/s<80?2:1,Math.round(h*0.012/s));let merged=true;   // thin strokes of small cards break apart
  while(merged){merged=false;
    for(let i=0;i<comps.length&&!merged;i++)for(let j=i+1;j<comps.length&&!merged;j++){const A=comps[i],B=comps[j];
      if(A.x0-gap<=B.x1&&B.x0-gap<=A.x1&&A.y0-gap<=B.y1&&B.y0-gap<=A.y1&&Math.max(A.y1,B.y1)-Math.min(A.y0,B.y0)+1<=h*0.175/s){
        comps[i]={x0:Math.min(A.x0,B.x0),x1:Math.max(A.x1,B.x1),y0:Math.min(A.y0,B.y0),y1:Math.max(A.y1,B.y1),ids:A.ids.concat(B.ids)};comps.splice(j,1);merged=true}}}
  const minH=h*(soft?0.075:0.09)/s,maxH=h*0.2/s;
  const ok=comps.filter(c=>c.y1-c.y0+1>=minH&&c.y1-c.y0+1<=maxH&&(c.x1-c.x0+1)<=w*0.22/s).sort((a,b)=>a.y0-b.y0);
  if(!ok.length)return null;
  const top=ok[0].y0,cand=ok.filter(c=>c.y0<=top+(ok[0].y1-ok[0].y0)*0.5).sort((a,b)=>a.x0-b.x0);const g=cand[0];
  const parts=[g];for(const c of ok)if(c!==g&&c.x0>g.x1&&c.x0-g.x1<(g.y1-g.y0)*0.6&&Math.abs(c.y0-g.y0)<(g.y1-g.y0)*0.4)parts.push(c);
  const bx0=Math.min(...parts.map(c=>c.x0)),bx1=Math.max(...parts.map(c=>c.x1)),by0=Math.min(...parts.map(c=>c.y0)),by1=Math.max(...parts.map(c=>c.y1));
  const bw=bx1-bx0+1,bh=by1-by0+1,box={x:X0+bx0*s,y:Y0+by0*s,w:bw*s,h:bh*s};
  return {v:inkFeat(f,box),aspect:bw/bh,box}}
// A Joker's corner reads JOKER as five letters stacked in one column; a rank corner has only the rank and its suit.
// Returns the longest run of letter-sized ink pieces stacked one under another in the window (ch = card height).
function letterStack(f,X0,Y0,X1,Y1,ch){X0=Math.round(X0);Y0=Math.round(Y0);const W=Math.round(X1)-X0,H=Math.round(Y1)-Y0;if(W<4||H<4)return 0;
  const ink=new Uint8Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const p=px(f,X0+x,Y0+y),mn=Math.min(...p),mx=Math.max(...p);ink[y*W+x]=(mx<180||(mx-mn>70&&mn<150))?1:0}
  const lab=new Int32Array(W*H).fill(-1),cs=[];
  for(let i=0;i<ink.length;i++){if(!ink[i]||lab[i]>=0)continue;const q=[i];lab[i]=cs.length;const c={x0:1e9,x1:-1,y0:1e9,y1:-1,n:0};
    while(q.length){const j=q.pop(),x=j%W,y=(j/W)|0;c.n++;c.x0=Math.min(c.x0,x);c.x1=Math.max(c.x1,x);c.y0=Math.min(c.y0,y);c.y1=Math.max(c.y1,y);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;const k=ny*W+nx;if(ink[k]&&lab[k]<0){lab[k]=lab[i];q.push(k)}}}
    cs.push(c)}
  const L=cs.filter(c=>{const h=c.y1-c.y0+1,w=c.x1-c.x0+1;return h>=ch*0.035&&h<=ch*0.12&&w<=h*1.6&&w>=2}).sort((a,b)=>a.y0-b.y0);
  let best=0;for(let i=0;i<L.length;i++){let run=1,a=L[i];
    for(let j=i+1;j<L.length;j++){const b=L[j],ha=a.y1-a.y0+1,hb=b.y1-b.y0+1,gap=b.y0-a.y1;
      if(gap<-1||gap>Math.max(ha,hb)*0.7)continue;if(Math.abs((a.x0+a.x1)-(b.x0+b.x1))/2>Math.max(ha,hb)*0.6)continue;if(Math.max(ha,hb)>Math.min(ha,hb)*2)continue;
      run++;a=b}
    best=Math.max(best,run)}
  return best}
// Rank shape fingerprint: how dark the ink is (0 white .. 1 full ink), sampled smoothly from the picture over the
// rank's box plus a small margin, on a 16 x 20 grid, then softened. Works the same for big and small cards.
function inkAt(f,x,y){const X=Math.max(0,Math.min(f.W-2,Math.floor(x))),Y=Math.max(0,Math.min(f.H-2,Math.floor(y))),ax=x-X,ay=y-Y;let v=0;
  for(const [dx,dy,w] of [[0,0,(1-ax)*(1-ay)],[1,0,ax*(1-ay)],[0,1,(1-ax)*ay],[1,1,ax*ay]]){const i=((Y+dy)*f.W+X+dx)*4;
    v+=w*Math.max(0,Math.min(1,(210-Math.min(f.d[i],f.d[i+1],f.d[i+2]))/130))}return v}
function inkFeat(f,b){const pad=0.1,x0=b.x-b.w*pad,y0=b.y-b.h*pad,w=b.w*(1+2*pad),h=b.h*(1+2*pad),o=new Array(GW*GH);
  for(let gy=0;gy<GH;gy++)for(let gx=0;gx<GW;gx++){let t=0;for(let sy=0;sy<3;sy++)for(let sx=0;sx<3;sx++)t+=inkAt(f,x0+(gx+(sx+.5)/3)*w/GW,y0+(gy+(sy+.5)/3)*h/GH);o[gy*GW+gx]=t/9}
  return blur(o).map(v=>Math.round(v*100)/100)}
function textFeat(f,box){// white HUD text in a box -> 32x8 feature
  const [x0,y0,x1,y1]=box,o=[];for(let gy=0;gy<8;gy++)for(let gx=0;gx<32;gx++){let s=0,n=0;
    for(let y=y0+gy*(y1-y0)/8;y<y0+(gy+1)*(y1-y0)/8;y+=1)for(let x=x0+gx*(x1-x0)/32;x<x0+(gx+1)*(x1-x0)/32;x+=1){n++;if(Math.min(...px(f,x,y))>200)s++}
    o.push(n?s/n:0)}return o}
const dist=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);return s/a.length};
function blur(v){const o=new Array(GW*GH).fill(0);for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){let s=0,n=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=GW||Y>=GH)continue;const wt=(dx||dy)?1:2;s+=v[Y*GW+X]*wt;n+=wt}
  o[y*GW+x]=s/n}return o}
// Glyph distance: 1 - correlation of the two fingerprints (best over one-cell shifts, so small tilts and size
// changes matter less), plus a little for a different width-to-height ratio. 0 = identical.
function gdist(a,b){if(a.v.length!==b.v.length)return 9;let best=-2;
  for(let sy=-1;sy<=1;sy++)for(let sx=-1;sx<=1;sx++){let sa=0,sb=0,saa=0,sbb=0,sab=0,n=0;
    for(let y=0;y<GH;y++){const Y=y+sy;if(Y<0||Y>=GH)continue;for(let x=0;x<GW;x++){const X=x+sx;if(X<0||X>=GW)continue;
      const u=a.v[y*GW+x],v=b.v[Y*GW+X];sa+=u;sb+=v;saa+=u*u;sbb+=v*v;sab+=u*v;n++}}
    const ca=saa-sa*sa/n,cb=sbb-sb*sb/n;if(ca>1e-9&&cb>1e-9)best=Math.max(best,(sab-sa*sb/n)/Math.sqrt(ca*cb))}
  return 1-best+Math.abs(Math.log((a.aspect||1)/(b.aspect||1)))*0.15}
// Nearest learned shape. Accepted when it is close (under 0.26) and clearly closer than any other rank; a rank with
// no example yet then reads as unknown rather than as the nearest wrong rank.
function classify(g,lib){if(!g||!lib.length)return {rank:null,d:1,margin:0};const byRank={};
  for(const t of lib){const d=gdist(g,t);if(!(t.r in byRank)||d<byRank[t.r])byRank[t.r]=d}
  const order=Object.entries(byRank).sort((a,b)=>a[1]-b[1]);const [r,d]=order[0],second=order[1]?order[1][1]:1;
  const ok=d<0.26&&second-d>0.04;return {rank:ok?+r:null,guess:+r,d,margin:second-d}}
// ---------- finding the table anywhere in the frame ----------
// The board row (13 diamonds) is located by multi-scale template matching on an edge map, so the window
// may be any size or shape, letterboxed, or just part of a whole-screen capture.
const BOARD_REF=[80,440,1840,270];   // x, y, w, h of the template region, reference game coordinates
function grayDown(f,rect,ow,oh){// box-averaged grayscale of rect into ow x oh
  const [rx,ry,rw,rh]=rect,o=new Float32Array(ow*oh),sx=rw/ow,sy=rh/oh,st=Math.max(1,Math.floor(Math.min(sx,sy)/2));
  for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){let s=0,n=0;
    for(let yy=ry+y*sy;yy<ry+(y+1)*sy;yy+=st)for(let xx=rx+x*sx;xx<rx+(x+1)*sx;xx+=st){const X=xx|0,Y=yy|0;if(X<0||Y<0||X>=f.W||Y>=f.H){n++;continue}const i=(Y*f.W+X)*4;s+=f.d[i]*0.3+f.d[i+1]*0.55+f.d[i+2]*0.15;n++}
    o[y*ow+x]=n?s/n:0}return o}
function edges(g,w,h){const o=new Float32Array(w*h);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;o[i]=Math.abs(g[i+1]-g[i-1])+Math.abs(g[i+w]-g[i-w])}return o}
function resample(a,w,h,nw,nh){const o=new Float32Array(nw*nh);for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){
  const x0=x*w/nw,x1=(x+1)*w/nw,y0=y*h/nh,y1=(y+1)*h/nh;let s=0,n=0;
  for(let yy=Math.floor(y0);yy<Math.max(Math.floor(y0)+1,Math.ceil(y1));yy++)for(let xx=Math.floor(x0);xx<Math.max(Math.floor(x0)+1,Math.ceil(x1));xx++){s+=a[Math.min(h-1,yy)*w+Math.min(w-1,xx)];n++}
  o[y*nw+x]=s/n}return o}
function prepT(t){let m=0;for(const v of t)m+=v;m/=t.length;let n=0;const z=new Float32Array(t.length);t.forEach((v,i)=>{z[i]=v-m;n+=z[i]*z[i]});return {z,n:Math.sqrt(n)||1}}
function ncc(F,fw,fh,T,tw,th,x0,y0){let sf=0,sff=0,st=0;const n=tw*th;
  for(let y=0;y<th;y++){const r=(y0+y)*fw+x0,tr=y*tw;for(let x=0;x<tw;x++){const v=F[r+x];sf+=v;sff+=v*v;st+=v*T.z[tr+x]}}
  const varf=sff-sf*sf/n;return varf>1e-6?st/(Math.sqrt(varf)*T.n):0}
let boardT=null;
function boardTemplate(){if(boardT)return boardT;const b=PORTAU_TEMPLATES.board;if(!b)return null;
  const a=new Float32Array(b.w*b.h);for(let i=0;i<a.length;i++)a[i]=parseInt(b.data[i],36);boardT={a,w:b.w,h:b.h};return boardT}
let hintT=null;   // board template prepared at the size of the previous pose
function locate(f,hint){const B=boardTemplate();if(!B||f.W<160||f.H<90)return null;   // far too small to show the table
  const WW=Math.min(480,f.W),sc=f.W/WW,WH=Math.round(f.H/sc);
  // quick check of the previous pose, on just the board's part of the frame
  // (same frame size only: a resized window can give the same 480-wide working size with another scale)
  if(hint&&hint.fW===f.W&&hint.fH===f.H){const th=Math.max(4,Math.round(hint.u*B.h/B.w)),m=2,X=hint.X-m,Y=hint.Y-m,w=hint.u+2*m,h=th+2*m;
    if(X>=0&&Y>=0&&X+w<=WW&&Y+h<=WH){if(!hintT||hintT.u!==hint.u)hintT={u:hint.u,T:prepT(resample(B.a,B.w,B.h,hint.u,th))};
      const g=edges(grayDown(f,[X*sc,Y*sc,w*sc,h*sc],w,h),w,h),base=hint.base||hint.score,v=ncc(g,w,h,hintT.T,hint.u,th,m,m);
      if(v>base-0.12&&v>0.35)return {...hint,base,score:v}}}
  const G=edges(grayDown(f,[0,0,f.W,f.H],WW,WH),WW,WH);
  const tryPose=(u,X,Y)=>{const th=Math.max(4,Math.round(u*B.h/B.w));if(X<0||Y<0||X+u>WW||Y+th>WH)return -1;return ncc(G,WW,WH,prepT(resample(B.a,B.w,B.h,u,th)),u,th,X,Y)};
  let best={score:-1};
  for(let u=Math.round(WW*0.3);u<=WW;u=Math.ceil(u*1.06)){// coarse: shrink frame so the template is 64 wide
    const cs=64/u,cw=Math.max(64,Math.round(WW*cs)),ch=Math.round(WH*cs),th=Math.max(3,Math.round(64*B.h/B.w));if(ch<th)continue;
    const C=resample(G,WW,WH,cw,ch),T=prepT(resample(B.a,B.w,B.h,64,th));
    for(let y=0;y+th<=ch;y++)for(let x=0;x+64<=cw;x++){const v=ncc(C,cw,ch,T,64,th,x,y);if(v>best.score)best={score:v,u,X:Math.round(x/cs),Y:Math.round(y/cs)}}}
  if(best.score<0.4)return null;   // nothing table-like in view
  // refine at working resolution
  let r={...best,score:tryPose(best.u,best.X,best.Y)};
  for(const du of [-0.04,-0.02,0,0.02,0.04]){const u=Math.round(best.u*(1+du)),step=Math.max(1,Math.round(u/160));
    for(let dy=-6;dy<=6;dy+=step)for(let dx=-8;dx<=8;dx+=step){const v=tryPose(u,best.X+dx,best.Y+dy);if(v>r.score)r={score:v,u,X:best.X+dx,Y:best.Y+dy}}}
  let k=r.u*sc/BOARD_REF[2],ox=r.X*sc-BOARD_REF[0]*k,oy=r.Y*sc-BOARD_REF[1]*k;
  // fine: crop around the board so it is ~460 px wide, and refine scale and position there
  const bw=r.u*sc,fs=bw/460;{const pad=0.06*bw,rx=r.X*sc-pad,ry=r.Y*sc-pad,rw=bw+2*pad,rh=bw*B.h/B.w+2*pad;
    const fw=Math.round(rw/fs),fh=Math.round(rh/fs),E=edges(grayDown(f,[rx,ry,rw,rh],fw,fh),fw,fh),bx=Math.round(pad/fs);let fb={v:-1};
    for(let du=-0.03;du<=0.0301;du+=0.006){const u=Math.round(460*(1+du)),th=Math.round(u*B.h/B.w),T=prepT(resample(B.a,B.w,B.h,u,th));
      for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){const X=bx+dx,Y=bx+dy;if(X<0||Y<0||X+u>fw||Y+th>fh)continue;const v=ncc(E,fw,fh,T,u,th,X,Y);if(v>fb.v)fb={v,u,X,Y}}}
    if(fb.v>0){k=fb.u*fs/BOARD_REF[2];ox=rx+fb.X*fs-BOARD_REF[0]*k;oy=ry+fb.Y*fs-BOARD_REF[1]*k}}
  if(r.score<0.5)return null;          // the real table scores about 0.7; other rows of boxes stay well below
  return {...r,WW,WH,fW:f.W,fH:f.H,k,ox,oy}}
// Find the PLAYING label (the HUD may sit anywhere left of the table) and say whose turn it is.
// Coarse search over a small bright-text mask, then refine the best few spots at finer resolution.
let labelT=null,labelFast=null;
function readTurn(f,pose,mHint){const t=PORTAU_TEMPLATES.label;if(!t)return null;
  if(!labelT){labelT=new Float32Array(t.w*t.h);for(let i=0;i<labelT.length;i++)labelT[i]=parseInt(t.data[i],36)}
  const k=pose.k,x0=Math.max(0,pose.ox-700*k),x1=Math.min(f.W,pose.ox+400*k),y0=Math.max(0,pose.oy+150*k),y1=Math.min(f.H,pose.oy+1150*k);
  if(x1-x0<40||y1-y0<40)return null;
  // fast: once the label has been found on both sides, look only around those two spots
  const at=pose.labelAt;
  if(mHint&&at&&at[0]&&at[1]){const wf=Math.max(1,k*1.2),tw=Math.round(t.w*k*mHint/wf),th=Math.max(3,Math.round(t.h*k*mHint/wf)),r=4,mw=tw+2*r,mh=th+2*r;
    if(!labelFast||labelFast.tw!==tw||labelFast.th!==th)labelFast={tw,th,T:prepT(resample(labelT,t.w,t.h,tw,th))};
    let best={v:-1};
    for(const side of [0,1]){const a=at[side],rx=a.x-r*wf,ry=a.y-r*wf,M=grayDown(f,[rx,ry,mw*wf,mh*wf],mw,mh).map(v=>v>200?1:0);
      for(let y=0;y+th<=mh;y++)for(let x=0;x+tw<=mw;x++){const v=ncc(M,mw,mh,labelFast.T,tw,th,x,y);if(v>best.v)best={v,side,x:rx+x*wf,y:ry+y*wf}}}
    if(best.v>=0.55){at[best.side]={x:best.x,y:best.y};return {turn:best.side,score:best.v,m:mHint}}}
  const mask=ws=>{const rw=Math.round((x1-x0)/ws),rh=Math.round((y1-y0)/ws);return {rw,rh,R:grayDown(f,[x0,y0,x1-x0,y1-y0],rw,rh).map(v=>v>200?1:0)}};
  const scales=mHint?[mHint]:[0.6,0.7,0.8,0.9,1,1.12,1.25,1.4,1.6];
  // coarse
  const wf=Math.max(1,k*1.2),F=mask(wf),wc=wf*2.5,C={rw:Math.round(F.rw/2.5),rh:Math.round(F.rh/2.5)};C.R=resample(F.R,F.rw,F.rh,C.rw,C.rh);let cands=[];
  for(const m of scales){const tw=Math.round(t.w*k*m/wc),th=Math.max(3,Math.round(t.h*k*m/wc));if(tw<8||tw>C.rw||th>C.rh)continue;
    const T=prepT(resample(labelT,t.w,t.h,tw,th));
    for(let y=0;y+th<=C.rh;y++)for(let x=0;x+tw<=C.rw;x++){const v=ncc(C.R,C.rw,C.rh,T,tw,th,x,y);if(v>0.3)cands.push({v,m,X:x0+x*wc,Y:y0+y*wc})}}
  cands.sort((a,b)=>b.v-a.v);const top=[];
  for(const c of cands){if(top.length>=6)break;if(top.every(o=>Math.abs(o.X-c.X)>40*k||Math.abs(o.Y-c.Y)>15*k))top.push(c)}
  // refine
  let best={v:-1};
  for(const c of top)for(const mm of [0.94,1,1.06]){const m=c.m*mm,tw=Math.round(t.w*k*m/wf),th=Math.max(3,Math.round(t.h*k*m/wf));if(tw>F.rw||th>F.rh)continue;
    const T=prepT(resample(labelT,t.w,t.h,tw,th)),cx=Math.round((c.X-x0)/wf),cy=Math.round((c.Y-y0)/wf),r=Math.ceil(wc/wf)+1;
    for(let y=Math.max(0,cy-r);y<=Math.min(F.rh-th,cy+r);y++)for(let x=Math.max(0,cx-r);x<=Math.min(F.rw-tw,cx+r);x++){
      const v=ncc(F.R,F.rw,F.rh,T,tw,th,x,y);if(v>best.v)best={v,m:c.m,y:y0+(y+th/2)*wf,X:x0+x*wf,Y:y0+y*wf}}}
  if(best.v<0.45)return null;
  const turn=best.y>pose.oy+559*k?0:1;
  // remember where it sits on this side; until the other side has been seen, expect it straight above or below (the
  // labels are 761 units apart on every screenshot so far; a wrong guess only means a full search next time)
  if(mHint===best.m){const L=pose.labelAt=pose.labelAt||{};L[turn]={x:best.X,y:best.Y};
    if(!L[1-turn]||L[1-turn].guess)L[1-turn]={x:best.X,y:best.Y+(turn?761:-761)*k,guess:true}}
  return {turn,score:best.v,m:best.m}}
// ---------- scores ("N POINTS" above each portrait) ----------
// White text: pieces of text height, grouped into lines; the score is what stands before the widest gap at the start of a line, with
// a wide word (POINTS) after it. Each digit is matched against PORTAU_TEMPLATES.digits.
const DGX=7,DGY=10;
function digitFeat(f,b){const pad=1,x0=b.x-pad,y0=b.y-pad,w=b.w+2*pad,h=b.h+2*pad,o=[];
  for(let gy=0;gy<DGY;gy++)for(let gx=0;gx<DGX;gx++){let t=0;for(let sy=0;sy<3;sy++)for(let sx=0;sx<3;sx++){
      const p=px(f,x0+(gx+(sx+.5)/3)*w/DGX,y0+(gy+(sy+.5)/3)*h/DGY);t+=Math.max(0,Math.min(1,(Math.min(...p)-90)/120))}
    o.push(Math.round(t/9*100)/100)}
  return {v:o,aspect:b.w/b.h}}
function ddist(a,b){const n=a.v.length;if(n!==b.v.length)return 9;let sa=0,sb=0,saa=0,sbb=0,sab=0;
  for(let i=0;i<n;i++){const u=a.v[i],v=b.v[i];sa+=u;sb+=v;saa+=u*u;sbb+=v*v;sab+=u*v}
  const c=(sab-sa*sb/n)/Math.sqrt(Math.max(1e-9,(saa-sa*sa/n)*(sbb-sb*sb/n)));return 1-c+0.3*Math.abs(Math.log(a.aspect/b.aspect))}
function textLines(f,x0,y0,x1,y1,k){x0=Math.max(0,Math.round(x0));y0=Math.max(0,Math.round(y0));x1=Math.min(f.W,Math.round(x1));y1=Math.min(f.H,Math.round(y1));
  const W=x1-x0,H=y1-y0;if(W<10||H<10)return [];
  const m=new Uint8Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=((y0+y)*f.W+x0+x)*4;m[y*W+x]=Math.min(f.d[i],f.d[i+1],f.d[i+2])>185?1:0}
  const lab=new Int32Array(W*H).fill(-1),cs=[];
  for(let i=0;i<m.length;i++){if(!m[i]||lab[i]>=0)continue;const q=[i];lab[i]=cs.length;const c={x0:1e9,x1:-1,y0:1e9,y1:-1,n:0};
    while(q.length){const j=q.pop(),x=j%W,y=(j/W)|0;c.n++;c.x0=Math.min(c.x0,x);c.x1=Math.max(c.x1,x);c.y0=Math.min(c.y0,y);c.y1=Math.max(c.y1,y);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;const k2=ny*W+nx;if(m[k2]&&lab[k2]<0){lab[k2]=lab[i];q.push(k2)}}}
    cs.push(c)}
  const P=cs.map(c=>({x:x0+c.x0,y:y0+c.y0,w:c.x1-c.x0+1,h:c.y1-c.y0+1,n:c.n})).filter(c=>c.h>=8*k&&c.h<=22*k&&c.w<=c.h*1.3&&c.n>=c.h*0.6).sort((a,b)=>a.x-b.x);
  const lines=[];for(const c of P){const cy=c.y+c.h/2;const L=lines.find(l=>Math.abs(l.cy-cy)<l.h*0.35&&Math.abs(l.h-c.h)<l.h*0.3);
    if(L){L.items.push(c)}else lines.push({cy,h:c.h,items:[c]})}
  for(const L of lines){L.words=[];for(const c of L.items){const w=L.words[L.words.length-1],last=w&&w[w.length-1];
      if(w&&c.x-(last.x+last.w)<=L.h*0.45)w.push(c);else L.words.push([c])}}
  return lines}
function readScoreIn(f,x0,y0,x1,y1,k){const T=(typeof PORTAU_TEMPLATES!=='undefined'&&PORTAU_TEMPLATES.digits)||[];if(!T.length)return null;
  let best=null;
  if(k<0.6)return null;   // digits under about 10 pixels tall: a wrong score is worse than none
  for(const L of textLines(f,x0,y0,x1,y1,k)){const I=L.items;if(I.length<2)continue;
    // the number ends at the widest gap among the first pieces: in a smaller window the 1 of a 16 can stand as far from
    // the 6 as a word does, or a letter of POINTS can be missing. What follows must still be as wide as a word.
    const gap=i=>I[i+1].x-(I[i].x+I[i].w);let cut=0;for(let i=1;i<Math.min(3,I.length-1);i++)if(gap(i)>gap(cut))cut=i;
    const num=I.slice(0,cut+1);let end=I[cut+1].x+I[cut+1].w;for(let i=cut+2;i<I.length&&I[i].x-end<L.h*1.5;i++)end=I[i].x+I[i].w;
    if(gap(cut)<L.h*0.15||gap(cut)>L.h*2||end-I[cut+1].x<L.h*1.8)continue;
    let ok=true,val=0,worst=0;const ds=[];
    for(const c of num){const g=digitFeat(f,c);let b1=9,b2=9,d1=-1;
      for(const t of T){const d=ddist(g,t);if(d<b1){if(t.d!==d1)b2=b1;b1=d;d1=t.d}else if(d<b2&&t.d!==d1)b2=d}
      ds.push({d:d1,dist:+b1.toFixed(3),margin:+(b2-b1).toFixed(3)});if(b1>0.3||b2-b1<0.03)ok=false;worst=Math.max(worst,b1);val=val*10+d1}
    const cand={value:ok?val:null,guess:val,digits:ds,worst,y:L.cy};if(!best||(cand.value!=null)>(best.value!=null)||worst<best.worst)best=cand}
  return best}
function readScores(f,pose){if(!pose)return null;const k=pose.k,ox=pose.ox,oy=pose.oy;
  // top-left (House) and bottom-left (you) corners of the game; the bottom one moves with the window height
  const top=readScoreIn(f,ox+30*k,Math.max(0,oy+40*k),ox+330*k,oy+260*k,k);
  const bot=readScoreIn(f,ox+30*k,oy+760*k,ox+330*k,Math.min(f.H,oy+1060*k),k);
  return {you:bot,house:top}}
// The playable glow can wash out one side of the rank so only part of it is boxed: try the box at the usual widths for
// its height, held at its left, right and centre; take a match only if it is clearly the best.
function widened(f,gl,lib){let best=null;if(gl&&gl.box)for(const wr of [0.65,0.8,0.5,0.95])for(const at of [1,0,0.5]){const b=gl.box,nw=Math.round(b.h*wr);if(nw<=b.w+1)continue;
  const nb={x:Math.round(b.x-(nw-b.w)*at),y:b.y,w:nw,h:b.h},g={v:inkFeat(f,nb),aspect:nb.w/nb.h,box:nb},c=classify(g,lib);
  if(c.rank!=null&&c.d<0.24&&c.margin>0.1&&(!best||c.d<best.cl.d))best={gl:g,cl:{...c,widened:true}}}
  return best}
// ---------- full read ----------
function read(src,lib,textLib,hint){const f=src.d?src:frame(src);const g=gameArea(f);let M=mapper(g);
  const pose=locate(f,hint);
  if(pose)M={k:pose.k,c:(xr,yr)=>[pose.ox+xr*pose.k,pose.oy+yr*pose.k],l:M.l};
  const k=M.k;
  const res={board:[],hands:[[],[]],turn:null,boxes:[],game:g,pose};
  // board
  for(let i=0;i<13;i++){const [cx,cy]=M.c(REF.board.x0+i*REF.board.pitch,REF.board.cy);const w=REF.board.w*k,h=REF.board.h*k;
    // an empty slot is a dark diamond (light share about 0.1); a card is over 0.4 even when it is mostly artwork (Joker, J/Q/K) or in shade at the table's ends
    const wf=whiteFrac(f,cx-w*0.45,cy-h*0.45,cx+w*0.45,cy+h*0.45,130);let state=0,box=null,gl=null,cl=null;
    if(wf>0.2){state=1;box=cardBox(f,cx,cy,w,h);gl=box&&glyph(f,box.x+box.w/2,box.y+box.h/2,box.w,box.h);cl=classify(gl,lib.filter(t=>t.r===i||t.r===13));
      // A slot holds its own rank or a Joker. Number cards (A-10) are mostly white (0.75+); a Joker is mostly artwork (under 0.65),
      // so on A-10 the white share decides. J, Q and K are artwork too, so there only a clear Joker match counts.
      // On J, Q and K slots a Joker is told apart by the JOKER lettering down its corner.
      if(i<=9?wf<0.7:(cl.rank===13||(wf<0.7&&letterStack(f,cx-w*0.6,cy-h*0.6,cx,cy+h*0.15,h*0.95)>=4)))state=2}
    res.board.push(state);res.boxes.push({kind:'slot',i,cx,cy,w,h,box,state,glyph:gl,cl,wf})}
  // hands: 0 = you (bottom), 1 = House (top)
  for(const [p,H] of [[0,REF.mine],[1,REF.house]])H.cx.forEach((xr,j)=>{const [cx,cy]=M.c(xr,H.cy);const w=H.w*k,h=H.h*k;
    const wf=whiteFrac(f,cx-w*0.35,cy-h*0.35,cx+w*0.35,cy+h*0.35);
    // picture cards (K) are mostly artwork, so a low white share alone does not mean the place is empty
    const empty=()=>{res.boxes.push({kind:"hand",p,j,cx,cy,w,h,empty:true,wf})};
    if(wf<0.12)return empty();
    let gl,cl={rank:null,d:1};
    if(p===1){// House cards stand apart: box the card, then look only inside its corner. When the game is drawn small
      // the rank can touch the card's edge, so also try a window that starts just inside the card; keep the closer match.
      const cb=cardBox(f,cx,cy,w,h);
      if(cb)for(const ix of [-0.04,0.03])for(const iy of [-0.05,0.02]){const g2=glyph(f,cx,cy,w,h,[cb.x+cb.w*ix,cb.y+cb.h*iy,cb.x+cb.w*0.3,cb.y+cb.h*0.32]);
        if(!g2)continue;const c2=classify(g2,lib);if(!gl||c2.d<cl.d||(cl.rank==null&&c2.rank!=null)){gl=g2;cl=c2}}}
    if(!gl){gl=glyph(f,cx,cy,w,h);cl=classify(gl,lib)}
    // your fan of cards can sit a little left or right of its usual place (seen after trades): when the usual corner
    // window finds no rank, look a little to each side, nearest first, and keep the first rank found
    // (first the glow-clipped widths at the usual place: part of a 4 seen from the side can pass for an A)
    if(p===0&&cl.rank==null){const w2=widened(f,gl,lib);if(w2){gl=w2.gl;cl=w2.cl}}
    if(p===0&&cl.rank==null)for(const dx of [-0.15,0.12,-0.3]){const X=cx+w*dx,g2=glyph(f,X,cy,w,h);if(!g2)continue;const c2=classify(g2,lib);
      if(c2.rank!=null){const w2=widened(f,g2,lib);if(w2&&w2.cl.d<c2.d){gl=w2.gl;cl={...w2.cl,shifted:true}}else{gl=g2;cl={...c2,shifted:true}}break}}
    // Joker: its corner reads J-O-K-E-R down one column, which the rank reader can mistake for a J or miss altogether
    if(wf<0.6){let n=0;if(p===0)n=letterStack(f,cx-w*0.66,cy-h*0.66,cx-w*0.02,cy-h*0.02,h);
      else{const c=cardBox(f,cx,cy,w,h);if(c)n=letterStack(f,c.x-c.w*0.05,c.y-c.h*0.05,c.x+c.w*0.4,c.y+c.h*0.75,c.h)}
      // the J at the top of JOKER can pass for a J: a J corner with 3+ stacked letters is the Joker (a real J shows 2 at most)
      if(n>=4||(n>=3&&cl.rank===10))cl={rank:13,guess:13,d:0,margin:1,stack:n}}
    if(!gl&&cl.rank==null&&whiteFrac(f,cx-w*0.35,cy-h*0.35,cx+w*0.35,cy+h*0.35,130)<0.3)return empty();   // cards are 0.45+ here, even small artwork ones
    if(cl.rank==null){const w2=widened(f,gl,lib);if(w2){gl=w2.gl;cl=w2.cl}}
    const box=gl&&gl.box;
    res.hands[p].push(cl.rank);res.boxes.push({kind:"hand",p,j,cx,cy,w,h,box,glyph:gl,cl,wf})});
  // a shifted window must not have read the neighbouring card's corner
  const mine=res.boxes.filter(b=>b.kind==='hand'&&b.p===0);
  for(const b of mine)if(b.cl&&b.cl.shifted&&b.box)for(const o of mine){if(o===b||!o.box)continue;
    const ix=Math.min(b.box.x+b.box.w,o.box.x+o.box.w)-Math.max(b.box.x,o.box.x),iy=Math.min(b.box.y+b.box.h,o.box.y+o.box.h)-Math.max(b.box.y,o.box.y);
    if(ix>0&&iy>0&&ix*iy>0.3*b.box.w*b.box.h){b.cl={rank:null,d:1,guess:b.cl.guess};const k=mine.filter(x=>!x.empty).indexOf(b);if(k>=0)res.hands[0][k]=null;break}}
  res.scores=readScores(f,pose);
  // whose turn: find the PLAYING label; fall back to the fixed label boxes
  let tr=pose&&readTurn(f,pose,hint&&hint.labelM);if(!tr&&pose&&hint&&hint.labelM)tr=readTurn(f,pose);
  if(tr){res.turn=tr.turn;res.turnScore=tr.score;pose.labelM=tr.m}
  else if(textLib?.PLAYING){const sc={};for(const side of ['top','bot']){const b=REF.status[side];const [x0,y0]=M.l(b[0],b[1]),[x1,y1]=M.l(b[2],b[3]);
      const tf=textFeat(f,[x0,y0,x1,y1]);sc[side]=dist(tf,textLib.PLAYING)-(textLib.WAITING?dist(tf,textLib.WAITING):0)}
    // only when one box clearly reads PLAYING: with the label hidden (switching turns, a tooltip, the cursor) the two
    // boxes score about the same and a guess here was wrong about half the time, so no turn is given then
    const d=sc.top-sc.bot;res.turn=Math.abs(d)>0.15?(d>0?0:1):null;res.turnScore=sc}
  return res}
function statusFeats(src){const f=src.d?src:frame(src);const g=gameArea(f),M=mapper(g);const o={};
  for(const side of ['top','bot']){const b=REF.status[side];const [x0,y0]=M.l(b[0],b[1]),[x1,y1]=M.l(b[2],b[3]);o[side]=textFeat(f,[x0,y0,x1,y1])}return o}
// ---------- live vote ----------
// Live reads flicker while cards slide in and out. Each board slot, each card in a hand, the turn label and each score
// is taken as what at least K of the last reads (newest last, normally 5) agree on; until K agree, the value already
// shown (prev) is kept. A hand is voted card by card: a rank counts c times if at least K reads saw it c or more times,
// so one read that misreads one card never outvotes the others, even when no two reads are exactly alike.
// A card already shown stays until K reads say it has gone. Cards no rank wins for are left as null (unknown). Reads: {board,hands,turn,scores:[you,house],conf}.
// mem (kept between calls) holds a hand that turns up a "?" on the cards shown before for up to HOLD reads: mid-animation
// the old card is often voted out a read or two before the new one is agreed on.
function vote(win,prev,K=3,mem=null,HOLD=5){if(!win||win.length<(prev?K:2*K-1))return null;const last=win[win.length-1];   // nothing shown yet: wait for a full window
  // undecided: what is shown stays; with nothing shown yet, a slot or a hand waits for more reads (UNSET), and a turn or a
  // score is left unknown rather than taken from the newest read alone
  const UNSET={};let unset=false,turnSeen=true;
  const pick=(vals,fb,abstain)=>{const m=new Map();for(const v of vals){if(abstain&&v==null)continue;m.set(v,(m.get(v)||0)+1)}
    let best=null,bn=0;for(const [v,n] of m)if(n>bn){best=v;bn=n}
    if(bn>=K||(abstain&&m.size===1&&bn>=2))return best;if(fb===UNSET)unset=true;return fb};   // "not read" (null) is no vote for turn and scores
  const board=last.board.map((_,i)=>pick(win.map(r=>r.board[i]),prev?prev.board[i]:UNSET));
  const T0={};const turn0=pick(win.map(r=>r.turn),T0,true),turn=turn0===T0?(turnSeen=false,prev?prev.turn:null):turn0;
  const scores=[0,1].map(p=>pick(win.map(r=>r.scores[p]),prev?prev.scores[p]:null,true));
  const hands=[],conf=[],undecided=[0,0];
  for(const p of [0,1]){const fb=(prev?prev.hands[p]:last.hands[p]).slice();
    const size=pick(win.map(r=>r.hands[p].length),prev?fb.length:UNSET);if(size===UNSET)continue;
    const kth=f=>win.map(f).sort((a,b)=>b-a)[K-1];
    let h=[];const extra=[];
    for(let r=0;r<14;r++){const n=x=>x.filter(v=>v===r).length,c=kth(x=>n(x.hands[p]));for(let i=0;i<c;i++)h.push(r);
      // a card already shown stays until K reads say it is gone
      const P=prev?n(prev.hands[p]):0;if(P>c&&win.filter(x=>n(x.hands[p])<P).length<K)for(let i=c;i<P;i++)extra.push(r)}
    if(h.length>size){if(!prev){unset=true;continue}h=fb.filter(v=>v!=null)}   // too noisy to say: keep what is shown (or wait)
    else if(h.length+extra.length<=size)h=h.concat(extra).sort((a,b)=>a-b);
    const nulls=size-h.length;undecided[p]=Math.max(0,nulls-kth(x=>x.hands[p].filter(v=>v==null).length));
    while(h.length<size)h.push(null);hands.push(h);
    // confidence: the classifier's, from the newest read that has the card
    const used=win.map(()=>[]);
    conf.push(h.map(v=>{if(v==null)return 'unknown';for(let j=win.length-1;j>=0;j--){const H=win[j].hands[p];
      for(let i=0;i<H.length;i++)if(H[i]===v&&!used[j].includes(i)){used[j].push(i);return win[j].conf?win[j].conf[p][i]:'sure'}}return 'sure'}))}
  if(unset)return null;
  const held=[0,0];
  if(mem&&prev){mem.n=mem.n||[0,0];for(const p of [0,1]){
    if(!hands[p].includes(null)||prev.hands[p].includes(null)){mem.n[p]=0;continue}
    if(++mem.n[p]<HOLD){hands[p]=prev.hands[p].slice();conf[p]=hands[p].map(()=>'sure');held[p]=1}}}
  return {board,hands,turn,turnSeen,scores,conf,undecided,held,voted:true}}
return {read,frame,vote,statusFeats,gdist,glyph,cardBox,whiteFrac,letterStack,textLines,digitFeat,ddist,readScores,locate,grayDown,edges,RANKS,REF,BOARD_REF};
})();
if(typeof module!=='undefined')module.exports=PortauScan;
