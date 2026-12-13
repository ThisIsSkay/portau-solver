// Runs the look-ahead off the page's main thread, so live screen reading is not held up while it thinks. Same steps as
// the page's own search (analyse in app.js): every option at the first depth, then deeper passes on every play and on
// other options within a margin of the best, with a time budget after the first depth. Answers go back after each depth.
importScripts('engine.js');
onmessage=e=>{const {st,opt,depths,budget}=e.data,win=opt.obj==='win',t0=Date.now(),byKey=new Map();let active=null,used=0;
  const send=done=>postMessage({used,done,res:[...byKey.values()]});
  PE.memo=new Map();
  try{for(let di=0;di<depths.length;di++){const d=depths[di],keys=active?[...active]:optionKeys(st,opt),got=[];
      for(const k of keys){PE.deadline=used?t0+budget:Infinity;PE.nodes=0;
        try{got.push(...rootOptions(st,d,opt,new Set([k])))}catch(err){if(err!=='budget')throw err;send(true);return}}
      PE.deadline=Infinity;
      for(const o of got)byKey.set(o.key,{...o,depth:d});used=d;
      const best=Math.max(...got.map(o=>o.v)),margin=win?0.1:4;
      active=new Set(got.filter(o=>o.type==='play'||o.v>=best-margin).map(o=>o.key));
      send(di===depths.length-1)}}
  finally{PE.memo=null;PE.deadline=Infinity}};
