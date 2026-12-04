// Run in a real browser against an isolated tournament fixture; production feeds are never used.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright-core');

test('installed guide reopens offline and adopts new rounds and corrections online', {timeout:100000}, async t => {
  const source = 'https://chesscaddy.com/t/offline-test';
  const title = 'New England Pan-Orthodox Chess Tournament';
  let publishedRound = 1, revision = 1, result = 'Pending', guideRevision = '';
  let playoff = {finalists:[],games:[],champion:null};
  let offline = false;
  const standings = ['Test White','Test Black'].map((name,i) => ({
    name,rank:i+1,points:0,buchholz:0,sonnebornBerger:0,buchholzCut1:0
  }));
  function snapshot() {
    return {schemaVersion:1, source:'chess-caddy-published',sourceUrl:source,tournamentName:title,standings,
      updatedAt:new Date(Date.UTC(2026,11,5,16,revision)).toISOString(),rooms:{},
      rounds:Array.from({length:publishedRound},(_,i) => ({number:i+1,games:[
        {board:1,white:standings[i%2].name,black:standings[(i+1)%2].name,result:i===publishedRound-1?result:'1–0'}
      ]}))};
  }
  const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.webmanifest':'application/manifest+json'};
  const server = http.createServer((req,res) => {
    if (offline) {res.writeHead(503); res.end(); return;}
    const pathname = new URL(req.url,'http://localhost').pathname;
    const data = {'/chesscaddy-source.json':{enabled:true,url:source},'/chesscaddy-live.json':snapshot(),'/championship.json':playoff};
    if (data[pathname]) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data[pathname]));return;}
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!fs.existsSync(path.join(__dirname,file))) {res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',types[path.extname(file)] || 'application/octet-stream');
    if (file==='index.html') res.end(fs.readFileSync(path.join(__dirname,file),'utf8').replace('</title>',guideRevision+'</title>'));
    else res.end(fs.readFileSync(path.join(__dirname,file)));
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => {server.close(resolve); server.closeAllConnections();}));
  const origin = 'http://127.0.0.1:'+server.address().port;
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true});
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.route('https://raw.githubusercontent.com/**', route => route.abort());
  let page = await context.newPage();
  const errors = [];
  context.on('weberror', e => errors.push(e.error().message));
  const expectText = (selector,text) => page.waitForFunction(([s,v]) => document.querySelector(s)?.textContent.includes(v),[selector,text],{timeout:14000});
  await page.goto(origin+'/#pairings');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve,{once:true}));
  });
  await page.getByLabel('Player name').selectOption('Test White');
  await page.getByRole('button',{name:'Remember me'}).click();
  await expectText('#personal-game','You play White');
  await page.getByRole('button',{name:'Change player'}).click();
  await page.getByLabel('Player name').selectOption('Test Black');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await expectText('#personal-game','Test White');
  await page.locator('#personal-standing-link').click();
  assert.equal(new URL(page.url()).hash,'#standings');
  await expectText('#my-standing','Test White You');
  await page.getByRole('searchbox',{name:'Find a player'}).fill('Black');
  assert.equal(await page.locator('#my-standing').count(),0);
  await page.locator('#jump-standing').click();
  assert.equal(await page.locator('#my-standing').evaluate(el => el === document.activeElement),true);
  await page.getByRole('tab',{name:'Live pairings'}).click();
  await expectText('#live-status','Synced');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('ne-orthodox-chess.2026.v1.playoff'))?.savedAt);
  await page.close();
  offline = true;
  await context.setOffline(true);
  page = await context.newPage();
  await page.goto(origin+'/?installed=1#pairings');
  await expectText('#personal-game','You play White');
  await expectText('#live-status','Saved copy');
  await expectText('#standing-status','Saved copy');
  await expectText('#playoff-data-status','Saved playoff update');
  assert.equal(await page.title(),title+' | Rules');
  await page.goto(origin+'/?display=upper-room');
  await expectText('#wall-title','Round 1');
  await expectText('#wall-status','Saved copy');
  await page.setViewportSize({width:390,height:300});
  await expectText('#wall-page','Black · Page 1 of 2');
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expectText('#wall-page','White · Page 2 of 2');
  await page.setViewportSize({width:1280,height:820});
  await expectText('#wall-page','Black–White');
  assert.equal(await page.locator('#wall-count').textContent(),'');
  publishedRound=2; revision=2; offline=false;
  await context.setOffline(false);
  await expectText('#wall-title','Round 2');
  await expectText('#wall-status','Find your last name');
  await page.goto(origin+'/#pairings');
  await expectText('#personal-game','You play Black');
  result='0–1'; revision=3;
  await expectText('#personal-game','Result: 0–1');
  // A reachable relay fallback can still lag the last publication this device has seen.
  publishedRound=1; revision=1;
  await page.reload();
  await expectText('#personal-game','Round 2');
  await expectText('#live-status','Saved copy');
  publishedRound=2; revision=4; result='½–½';
  await expectText('#personal-game','Result: ½–½');
  await expectText('#live-status','Synced');
  guideRevision=' · updated';
  await page.reload();
  assert.ok((await page.title()).endsWith(guideRevision),'online navigation returns the edited guide');
  await page.waitForFunction(async () => (await (await caches.match(new URL('/index.html',location.href))).text()).includes('Rules · updated'));
  const urls=await page.evaluate(async () => {
    const cache=await caches.open((await caches.keys()).find(k=>k.startsWith('ne-orthodox-guide-shell-')));
    return (await cache.keys()).map(r=>new URL(r.url).pathname);
  });
  assert.ok(urls.includes('/manifest.webmanifest') && urls.includes('/icons/rook-512.png'));
  assert.ok(urls.every(url => !url.endsWith('.json') && !url.startsWith('/clock/')));
  assert.deepEqual(errors,[]);
});
