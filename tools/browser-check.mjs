import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp} from 'node:fs/promises';

const base=process.env.ROADFINITY_URL||'http://127.0.0.1:4173',out=await mkdtemp(join(tmpdir(),'roadfinity-'));
console.log('Screenshots',out);
for(const channel of process.argv.length>2?process.argv.slice(2):['chrome','msedge']){
  const browser=await chromium.launch({channel});
  try{
    console.log(channel,browser.version());
    const errors=[];
    function watch(page){
      page.setDefaultTimeout(45000);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
      page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
      page.on('console',m=>{
        if(m.type()==='error'||/fallback traffic|unavailable|GL_INVALID|WebGL: INVALID/i.test(m.text())){
          console.error(m.text());errors.push(m.text());
        }
      });
    }
    const p=await browser.newPage({viewport:{width:1280,height:720}});
    watch(p);
    const shot=(page,id)=>page.screenshot({path:join(out,channel+'-'+id+'.jpg'),quality:78});
    const speed=async page=>parseFloat(await page.innerText('#speed'));
    async function settings(page,value){
      await page.goto(base+'/settings/');
      const select=page.locator('select').first();
      await select.selectOption(value);
      await page.reload();
      assert.equal(await select.inputValue(),value);
    }
    // Inspect the HTML and CSS before the app runs, without activating <noscript>.
    await p.route('**/*',route=>route.request().resourceType()==='script'
      ?route.fulfill({contentType:'application/javascript',body:''}):route.continue());
    await p.goto(base+'/play.html?mode=infinite');
    assert.equal(await p.locator('#overlay').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(4, 9, 17)');
    await shot(p,'drive-before-js');
    await p.goto(base+'/');
    assert.ok(await p.isVisible('.hero .cta'));
    assert.equal(await p.locator('html').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(8, 11, 16)');
    assert.doesNotMatch(await p.innerText('body'),/Enable JavaScript/);
    await shot(p,'home-before-js');
    await p.unrouteAll({behavior:'wait'});
    await p.reload();
    await p.waitForSelector('a[aria-label="Wallet: 0 coins"]');
    console.log('Initial page styles and home hydration passed');
    const paths=new Set(await p.locator('a').evaluateAll(links=>links.map(a=>a.pathname)));
    paths.delete('/play.html');
    assert.equal(paths.size,10);
    const titles=new Set();
    for(const path of paths){
      await p.goto(base+path);
      await p.waitForSelector('main h1',{state:'attached'});
      titles.add(await p.title());
      assert.ok(await p.locator('meta[name=description]').getAttribute('content'));
      assert.equal(await p.locator('.placement').count(),0);
      if(path==='/garage/'){
        await p.getByText(/Drag to rotate/).waitFor();
        await p.click('.reset');
        await shot(p,'garage');
      }
    }
    assert.equal(titles.size,10);
    console.log('Navigation and garage passed');
    for(const [mode,tier] of Object.entries({relax:'Low',infinite:'Low',storm:'Medium',night:'High',daily:'Auto'})){
      await settings(p,tier);
      await p.goto(base+'/modes/');
      await p.click('a[href="/play.html?mode='+mode+'"]');
      await p.waitForSelector('#start:enabled');
      assert.equal(await p.locator('#weather-preview,.placement').count(),0);
      await p.click('#start');
      await p.keyboard.down('w');
      await p.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)>72);
      await p.keyboard.up('w');
      await p.keyboard.press('a',{delay:150});
      await p.keyboard.press('d',{delay:150});
      await shot(p,mode);
      const assets=await p.evaluate(()=>performance.getEntriesByType('resource').map(e=>e.name));
      assert.ok(assets.some(x=>x.endsWith('/api/vehicle')));
      assert.ok(!assets.some(x=>x.includes('bugatti.glb')));
      assert.equal(assets.some(x=>x.includes('/traffic/')),mode!=='relax');
      if(tier==='Low')assert.ok(!assets.some(x=>x.endsWith('-0.glb')));
      await p.keyboard.down('s');
      await p.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)<60);
      await p.keyboard.up('s');
      if(mode==='relax'){
        for(const name of ['Cockpit','Hood','Low rear','Cinematic','Bumper','Chase']){
          await p.keyboard.press('c');
          await p.waitForFunction(()=>Number(document.querySelector('canvas').style.opacity)<1,null,{timeout:3000});
          await p.keyboard.press('Escape');
          await p.waitForSelector('#restart');
          assert.equal(await p.textContent('#view span'),name);
          assert.equal(await p.locator('canvas').first().evaluate(c=>c.style.opacity),'1');
          await p.click('#start');
          await p.waitForTimeout(320);
          assert.equal(await p.locator('canvas').first().evaluate(c=>c.style.opacity),'1');
        }
      }
      await p.click('#pause');
      await p.click('#restart');
      await p.waitForSelector('#pause');
      assert.ok(parseFloat(await p.innerText('#distance'))<.03);
      await p.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>0);
      console.log(mode,tier,await speed(p));
      assert.deepEqual(errors,[]);
    }
    await p.close();
    const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    watch(mobile);
    const session=await mobile.context().newCDPSession(mobile);
    async function hold(key,ms){
      const box=await mobile.locator('[data-key='+key+']').boundingBox();
      const touchPoints=[{x:box.x+box.width/2,y:box.y+box.height/2}];
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints});
      await mobile.waitForTimeout(ms);
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    for(const path of paths){
      await mobile.goto(base+path);
      await mobile.waitForSelector('main');
      assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path);
      if(path==='/garage/')await mobile.getByText(/Drag to rotate/).waitFor();
    }
    await mobile.goto(base+'/');
    await mobile.tap('.burger');
    await mobile.tap('nav a[href="/modes/"]');
    await mobile.waitForSelector('.daily');
    await settings(mobile,'Auto');
    await mobile.goto(base+'/play.html?mode=relax');
    await mobile.waitForSelector('#start:enabled');
    await mobile.tap('#start');
    await mobile.waitForTimeout(750);
    await shot(mobile,'portrait');
    await hold('gas',1300);
    const fast=await speed(mobile);
    await hold('left',300);await hold('right',300);
    await hold('brake',900);
    assert.ok(fast>75&&await speed(mobile)<fast);
    await mobile.setViewportSize({width:844,height:390});
    await mobile.waitForTimeout(900);
    await shot(mobile,'landscape');
    await mobile.tap('#pause');
    await mobile.tap('#restart');
    await mobile.waitForSelector('#pause');
    console.log('Touch and layout checks passed');
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
