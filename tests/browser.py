"""Offline UI regressions. CHROMIUM_PATH may identify a local Chromium binary."""
import json
import os
from pathlib import Path
import shutil
import tempfile
import unittest
import zipfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = tempfile.TemporaryDirectory()
        archive = Path(cls.work.name) / 'solver.zip'
        with zipfile.ZipFile(archive, 'w') as z:
            for item in [ROOT/'index.html', *ROOT.glob('js/*.js'), *ROOT.glob('css/*.css')]:
                z.write(item, item.relative_to(ROOT))
        with zipfile.ZipFile(archive) as z:
            z.extractall(Path(cls.work.name)/'extracted')
        cls.url = (Path(cls.work.name)/'extracted/index.html').as_uri()
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or shutil.which('chromium'))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.work.cleanup()

    def setUp(self):
        self.ctx = self.browser.new_context(offline=True)
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        self.page.goto(self.url)

    def tearDown(self):
        self.ctx.close()
        self.assertEqual(self.errors, [])

    def js(self, code, arg=None):
        return self.page.evaluate(code, arg)

    def state(self):
        return self.js("JSON.parse(localStorage.portau_state_v1)")

    def log(self):
        return self.js("PortauLog.exportObj().entries")

    def fixture(self, **updates):
        self.js("""updates => {const s=JSON.parse(localStorage.portau_state_v1);
          Object.assign(s,{dp:2,b:Array(13).fill(1),h:[[0,0,0,0],[1,1,1,1]],sc:[3,2],cr:5,
            dn:2,tl:[1,1],ps:0,turn:0,fr:[[],[]],pf:-1,pfN:0},updates);
          localStorage.portau_state_v1=JSON.stringify(s)}""", updates)
        self.page.reload()

    def click(self, selector):
        self.page.locator(selector).first.evaluate('(el)=>el.click()')

    def option(self, text):
        self.page.locator('#out tr').filter(has=self.page.get_by_role('cell', name=text, exact=True)).get_by_role('button').click()

    def test_stale(self):
        self.fixture(b=[0]+[1]*12)
        self.page.wait_for_selector('[data-opt]')
        self.js("""() => {const old=[...document.querySelectorAll('#out tr')].find(r=>r.cells[0].textContent==='A at A').querySelector('button');
               document.querySelector('[data-slot="0"]').click();old.click()}""")
        self.assertEqual(self.state()['sc'], [3,2])
        self.assertEqual(self.state()['turn'], 0)
        self.assertNotIn('should play', self.page.locator('#verdict').inner_text())

    def test_controls_and_actions(self):
        self.fixture(b=[0,0]+[1]*11)
        orig = self.state()
        self.option('A at A')
        self.assertEqual(self.state()['sc'][0], 5)
        self.assertEqual(self.state()['dn'], 1)
        self.click('#undo')
        self.assertEqual(self.state(), orig)
        self.option('Trade your A')
        self.click('#p0 [data-r="2"]')
        st = self.state()
        self.assertEqual((st['sc'][0],st['tl'][0],st['fr'][0],st['disc'][0]),(2,0,[2],1))
        self.click('#tHouse')
        self.assertEqual(self.state()['turn'],1)
        self.click('#tMe')
        self.fixture(b=[1,1,0]+[1]*10)
        self.option('Trade All & End Turn')
        self.assertEqual((self.state()['turn'], self.state()['h'][0], self.state()['dn']),(1,[],0))
        self.click('#undo')
        self.option('End turn')
        self.option('End turn')
        self.page.wait_for_function("document.querySelector('#verdict').textContent.includes('Game over')")
        self.click('#reset')
        self.assertEqual(self.state()['sc'],[0,0])
        for val in [1,2,0]:
            self.click('[data-slot="5"]')
            self.assertEqual(self.state()['b'][5],val)
        self.click('#p0 [data-r="0"]')
        self.click('#p0 [data-r="0"]')
        self.click('#h0 button')
        self.assertEqual(self.state()['h'][0],[0])
        self.js("""() => {const e=document.querySelector('#cr');e.value='1';e.onchange({target:e})}""")
        self.assertTrue(self.page.locator('#p1 [data-r="0"]').is_disabled())
        for r in [1,2,3]:
            self.click(f'#p0 [data-r="{r}"]')
        self.assertEqual(self.page.locator('#p0 button:enabled').count(),0)
        self.assertEqual(len(self.state()['h'][0]),4)

    def test_settings(self):
        self.fixture()
        selectors = {'tc':'2','ac':'2','rc':'1','cr':'3','cj':'7','cp':'1','hm':'greedy',
                     'dp':'6','ob':'win0','tl0':'3','tl1':'2','dn':'8'}
        for name, v in selectors.items():
            before=self.state()
            self.js("""([id,v])=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('change'))}""",[name,v])
            after=self.state()
            self.assertNotEqual(after,before,name)
            self.page.reload()
            self.assertEqual(self.page.locator('#'+name).input_value(),v)
        self.assertEqual(len(self.log()),len(selectors))
        self.click('[data-adddc="2"]')
        self.assertIn('3',self.log()[-1]['discards'])
        self.click('[data-dc="2"]')
        self.assertNotIn('discards',self.log()[-1])

    def test_pending_and_reset(self):
        self.fixture()
        self.click('#h0 button')
        self.click('#h0 button')
        self.click('#reset')
        self.page.wait_for_timeout(1800)
        logs=self.log()
        self.assertEqual([e['src'] for e in logs],['manual','new-game'])
        self.assertEqual(logs[0]['you'],'A* A*')
        self.assertGreater(logs[-1]['match'],logs[0]['match'])

    def test_export(self):
        self.fixture()
        self.click('#h1 button')
        with self.page.expect_download() as event:
            self.click('#lgDl')
        data=json.loads(event.value.path().read_text())
        self.assertIn('cards',data['legend'])
        self.assertEqual(len(data['entries']),1)
        self.assertEqual(data['entries'][0]['house'],'2* 2* 2*')

    def scan_state(self,board, cards, corrected=None):
        self.js("""([board,cards,corrected])=>{
          const cv=document.createElement('canvas');
          PortauApp.apply({board,hands:cards.map(h=>h.filter(c=>c.r!==null).map(c=>c.r)),turn:0},
              {src:corrected?'scan-corrected':'scan-upload',cards,canvas:cv,corrected})
        }""",[board,cards,corrected])

    def test_scan_log(self):
        b=[0]*13
        def cards(hand):
            return [{'r':v,'j':i,'conf':'sure'} for i,v in enumerate(hand)]
        both=[cards([0,1,2,3]),cards([4,5,6,7])]
        self.scan_state(b,both)
        self.scan_state(b,both)
        self.assertEqual(len(self.log()),1)
        both[0][2]['conf']='unsure'
        self.scan_state(b,both)
        self.assertIn('3~',self.log()[-1]['you'])
        for i in [8,9]:
            b[i]=1
        self.scan_state(b,both)
        e=self.log()[-1]
        self.assertTrue(any('at once' in s for s in e['problems']))
        self.assertTrue(any('neither hand' in s for s in e['problems']))
        self.assertIn(e['pic'],self.js('PortauLog.exportObj().pictures'))
        b[8]=2
        self.scan_state(b,both)
        self.assertTrue(self.log()[-1]['needs_review'])
        b[8]=0
        self.scan_state(b,both)
        self.assertTrue(any('never leaves' in s for s in self.log()[-1]['problems']))
        m=self.log()[-1]['match']
        b[9]=0
        self.scan_state(b,both)
        self.assertGreater(self.log()[-1]['match'],m)
        both=[cards([0,0,0,0]),cards([0,5,6,7])]
        self.scan_state(b,both)
        self.assertTrue(any('deck holds' in s for s in self.log()[-1]['problems']))

    def test_correct_unknown(self):
        b=[1]+[0]*12
        both=[[{'r':None,'j':0},{'r':None,'j':1}],[{'r':None,'j':0}]]
        self.scan_state(b,both)
        both[0][1]={'r':6,'j':1,'conf':'hand'}
        self.scan_state(b,both,{'p':0,'j':1,'r':6})
        both[0][0]={'r':4,'j':0,'conf':'hand'}
        self.scan_state(b,both,{'p':0,'j':0,'r':4})
        e=self.log()[0]
        self.assertEqual(e['you'],'5* 7*')
        self.assertTrue(any("House's hand not recognised" in s for s in e['problems']))

    def test_quota_and_note(self):
        self.fixture()
        self.js("""() => {Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')}}""")
        for i in range(3):
            self.click(f'[data-slot="{i}"]')
        self.page.wait_for_timeout(1900)
        self.assertEqual(len(self.log()),3)
        self.page.once('dialog',lambda dialog:dialog.accept('checked'))
        self.click('[data-lgnote]')
        self.assertEqual(self.log()[-1]['note'],'checked')

    def test_responsive(self):
        self.js("""() => {window.gaps=[];let t=performance.now();
          setInterval(()=>{let now=performance.now();gaps.push(now-t);t=now},30);document.querySelector('#reset').click()}""")
        self.page.wait_for_function("!document.querySelector('#verdict').classList.contains('busy')",timeout=4100)
        self.assertLess(self.js('Math.max(...gaps)'),500)


if __name__ == '__main__':
    unittest.main()
