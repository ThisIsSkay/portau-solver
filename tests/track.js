// Bookkeeping over whole matches: plays random legal matches with the true state known, shows the page only what a
// scanner would see (every step; some steps skipped, as live scan does; or only the start of your turns, as when a
// screenshot is uploaded each turn) and compares the discards, deck count and "drawn this turn" marks it worked out with
// the truth. Needs Playwright: node tests/track.js [matches per mode] [seed]
const {chromium}=require('playwright');const path=require('path');
const N=+process.argv[2]||60,SEED=+process.argv[3]||5;
(async()=>{const b=await chromium.launch(),p=await b.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+path.resolve(__dirname,'..','index.html'));await p.evaluate(()=>{localStorage.clear()});await p.reload();
  const run=(mode,again)=>p.evaluate(([mode,N,SEED,again])=>{
    // the search is not under test here: stop the page from starting one after every step
    const st=window.setTimeout;window.setTimeout=(f,t,...a)=>t===0?0:st(f,t,...a);
    let seed=SEED;const rnd=()=>(seed=seed*16807%2147483647)/2147483647,ri=n=>Math.floor(rnd()*n),S=()=>JSON.parse(localStorage.portau_state_v1);
    const cnt=a=>{const c=Array(14).fill(0);a.forEach(x=>c[x]++);return c},set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('change'))};
    const out={checks:0,disc:0,dn:0,fr:0,ex:[]};
    for(let g=0;g<N;g++){if(!again||!g){document.getElementById('reset').click();set('dn',47)}
      const deck=[];for(let r=0;r<14;r++)for(let k=0;k<4;k++)deck.push(r);for(let i=55;i>0;i--){const j=ri(i+1);[deck[i],deck[j]]=[deck[j],deck[i]]}
      const h=[[],[]],b=Array(13).fill(0),sc=[0,0],disc=Array(14).fill(0);let turn=ri(2),fr=[],hist=[],known=true;
      for(let i=0;i<8;i++)h[i%2].push(deck.pop());while(deck[deck.length-1]===13)deck.unshift(deck.pop());b[deck.pop()]=1;
      const show=(start,first)=>{if(!(first||mode==='all'||(mode==='live'&&(start||rnd()>.25))||(mode==='turns'&&start&&turn===0)))return;
        const sorted=x=>x.slice().sort((a,b)=>a-b);
        PortauApp.apply({board:b.slice(),hands:[sorted(h[0]),sorted(h[1])],scores:sc.slice(),turn});const s=S();out.checks++;
        const bad=[];if(s.disc.join()!==disc.join())bad.push('disc');if(!again&&s.dn!==deck.length)bad.push('dn');if(cnt(s.fr[turn]).join()!==cnt(fr).join())bad.push('fr');
        for(const k of bad)out[k]++;
        if(bad.length&&known&&out.ex.length<6){out.ex.push(bad+': '+hist.slice(-5).join(' > ')+' | page disc '+s.disc.map((n,r)=>n?r+'x'+n:'').filter(Boolean)+' true '+disc.map((n,r)=>n?r+'x'+n:'').filter(Boolean)+' dn '+s.dn+'/'+deck.length+' fr '+s.fr[turn]+'/'+fr)}
        known=!bad.length;
        // each slip is counted once: put the page right again
        if(bad.length){s.disc=disc.slice();if(s.dn!=null)s.dn=deck.length;PortauTest.fix(s,fr)}};
      show(true,1);
      for(let guard=0;guard<300&&deck.length>5&&b.includes(0);guard++){const P=turn?'H':'Y',ms=movesFor(b,cnt(h[turn]),0),el=cnt(h[turn]);fr.forEach(x=>el[x]--);
        const can=sc[turn]>=1&&el.some(x=>x>0),T=()=>{const c=[...Array(14).keys()].filter(r=>el[r]>0).sort((x,y)=>(b[y]===1)-(b[x]===1)||rnd()-.5)[0];
          h[turn].splice(h[turn].indexOf(c),1);disc[c]++;sc[turn]--;const d=deck.pop();h[turn].push(d);fr.push(d);hist.push(P+' trades '+c+' gets '+d);show()};
        if(ms.length&&!(can&&rnd()<.2)){const m=ms[rnd()<.7?0:ri(ms.length)];h[turn].splice(h[turn].indexOf(m.c),1);sc[turn]+=m.pts;
          if(m.cap){h[turn].push(13);b[m.s]=1}else{b[m.s]=m.c===13?2:1;h[turn].push(deck.pop())}hist.push(P+' plays '+m.c+' at '+m.s)}
        else if(can&&(ms.length||rnd()<.6)){T();continue}
        else{h[turn].forEach(c=>disc[c]++);h[turn]=[deck.pop(),deck.pop(),deck.pop(),deck.pop()];hist.push(P+' trades all')}
        fr=[];turn=1-turn;show(true)}}
    window.setTimeout=st;return out},[mode,N,SEED,again]);
  await p.addScriptTag({content:'window.PortauTest={fix:(s,fr)=>PortauApp.testSet&&PortauApp.testSet(s,fr)}'});
  // most slips left are steps that look the same on screen (a card traded away and the same rank drawn between two reads)
  const lim={all:.02,live:.04,turns:.12},tot=[];
  for(const [mode,again] of [['all',false],['live',false],['turns',false],['live',true]]){const r=await run(mode,again),pc=k=>(100*r[k]/r.checks).toFixed(1)+'%';
    const ok=['disc','dn','fr'].every(k=>r[k]/r.checks<=lim[mode]);tot.push(ok);
    console.log(`${ok?'ok   ':'FAIL '}${mode}${again?', matches one after another without New game':''}: ${r.checks} reads; wrong discards ${pc('disc')}, deck count ${again?'-':pc('dn')}, drawn marks ${pc('fr')}`);
    if(process.env.V||!ok)console.log('   '+r.ex.join('\n   '))}
  console.log((errs.length?'FAIL ':'ok   ')+'no page errors '+JSON.stringify(errs));await b.close();process.exit(tot.every(Boolean)&&!errs.length?0:1)})();
