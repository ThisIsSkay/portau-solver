// Lock screen: hides the page until the password is typed, then remembers it. The page is served under a made-up https
// address, since local copies are not locked. Needs Playwright: PW=<password> node tests/gate.js
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),url='https://portau.test/index.html',type={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++};
(async()=>{const b=await chromium.launch(),ctx=await b.newContext({viewport:{width:1100,height:800}}),errs=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url()),f=path.join(root,u.pathname);
    return u.hostname==='portau.test'&&fs.existsSync(f)?r.fulfill({body:fs.readFileSync(f),contentType:type[path.extname(f)]}):r.abort()});
  const open=async()=>{const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(url);return p};
  const shown=p=>p.evaluate(()=>[!!document.getElementById('gate'),document.getElementById('verdict').offsetParent!==null]+'');
  const p=await open();ok(await shown(p)==='true,false','first visit: only the lock screen shows');
  ok(await p.evaluate(()=>document.activeElement.id)==='gatePw','the password box is ready to type in');
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/gate.png'});
  await p.fill('#gatePw','wrong');await p.keyboard.press('Enter');await p.waitForFunction(()=>document.getElementById('gateMsg').textContent);
  ok(await shown(p)==='true,false','a wrong password keeps it locked and says so');
  if(process.env.PW){await p.fill('#gatePw',' '+process.env.PW.toUpperCase()+' ');await p.keyboard.press('Enter');await p.waitForFunction(()=>!document.getElementById('gate'));
    ok(await shown(p)==='false,true','the right password opens the page (capitals and spaces around it are fine)');
    await p.waitForFunction(()=>/play|trade/i.test(document.getElementById('verdict').innerText));
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/gate-open.png'});
    await p.reload();ok(await shown(p)==='false,true','reload: not asked again');
    ok(await shown(await open())==='false,true','new tab: not asked again');
    await p.click('#reset');await p.reload();ok(await shown(p)==='false,true','New game does not lock it again');
    await p.evaluate(()=>localStorage.setItem('portau_gate','old'));await p.reload();ok(await shown(p)==='true,false','after a password change it asks once more')}
  const l=await b.newPage();await l.goto('file://'+root+'/index.html');ok(await shown(l)==='false,true','a local copy is not locked');
  ok(!errs.length,'no page errors '+JSON.stringify(errs));await b.close();process.exit(fails?1:0)})();
