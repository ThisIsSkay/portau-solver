({width,height,k})=>{
 const c=document.createElement('canvas');c.width=width;c.height=height;
 const ctx=c.getContext('2d');ctx.fillStyle='#171717';ctx.fillRect(0,0,width,height);
 const ox=(width-2000*k)/2,oy=(height-1152*k)/2;
 ctx.translate(ox,oy);ctx.scale(k,k);
 const t=PORTAU_TEMPLATES.board;
 // Convert the shipped edge template into a textured strip with that edge envelope.
 for(let y=0;y<t.h;y++)for(let x=0;x<t.w;x++){
   const e=parseInt(t.data[y*t.w+x],36),v=20+Math.min(225,e*7)*((x+y)%4<2?1:0);
   ctx.fillStyle='rgb('+v+' '+v+' '+v+')';ctx.fillRect(80+x*5,440+y*5,5,5)
 }
 ctx.fillStyle='white';ctx.fillRect(670,820,146,205);ctx.fillRect(710,280,100,90);
 // A mostly white rank face and an illustrated Joker on a number slot.
 ctx.fillStyle='white';ctx.fillRect(118,509,100,100);ctx.fillRect(258,509,50,100);
 return c;
}
