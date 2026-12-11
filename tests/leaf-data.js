// Training rows: features of positions met in self-play (from the side to move) and that side's final lead.
// node tests/leaf-data.js <polA> <polB> games seed out.json
const S=require('./selfplay.js');require('./playbook.js');const {E,P,view}=S;const {feats}=require('./leaf-features.js');
const [,,A,B,N,SD,OUT]=process.argv;S.setSeed(+SD);
const rows=[];
for(let g=0;g<+N;g++){const rec=[];
  const wrap=k=>(G,p,ms,fresh)=>{if(!fresh.length){const st=view(G,p,fresh);rec.push([p,E.empties(G.b),feats(st,0)])}return P[k](G,p,ms,fresh)};
  P._a=wrap(A);P._b=wrap(B);
  const r=S.game(['_a','_b'],g%2);
  for(const [p,e,f] of rec)rows.push([e,f,r.sc[p]-r.sc[1-p]])}
require('fs').writeFileSync(OUT,JSON.stringify(rows));console.log(OUT,rows.length,'rows');
