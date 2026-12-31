// Drive the normal game with actual keys. The observer only reads the
// motion returned by the game, including which road was selected.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5174';
const dir=join(tmpdir(),'roadfinity-final','flyover-drive');
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const origin=new URL(base).origin;
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  page.setDefaultTimeout(60000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.route(/\/src\/main\.js(\?|$)/,async route=>{
    const response=await route.fetch();
    const src=await response.text();
    const observe=`
      const record=window.roadCheck??={peak:0,maxOffset:0,contacts:0};
      record.s=motion.s;
      record.lane=motion.lane;
      record.peak=Math.max(record.peak,motion.lift);
      record.onRamp=motion.onRamp;
      if(motion.onRamp){
        const r=junction(world.route,motion.s);
        record.maxOffset=Math.max(record.maxOffset,Math.abs(motion.lane-r.offset));
        if(motion.contactEvents.some(c=>c.kind==='rail'&&c.state==='enter'))record.contacts++;
      }`;
    const body="import {junction} from '/src/interchange.js';\n"+src.replace('routeHud(motion);','routeHud(motion);'+observe);
    await route.fulfill({response,body});
  });
  await page.goto(base+'/play.html?mode=relax&seed=try19');
  await page.waitForSelector('#start:enabled');
  await page.selectOption('#graphics-quality','Low');
  await page.click('#start');
  const reach=s=>page.waitForFunction(n=>window.roadCheck?.s>=n,s);
  const shot=name=>page.screenshot({path:join(dir,name+'.jpg'),quality:94});
  await reach(45);
  await page.keyboard.down('d');
  await reach(92);
  await page.keyboard.up('d');
  await page.keyboard.down('a');
  await reach(110);
  await shot('divider');
  await reach(137);
  await page.keyboard.up('a');
  await reach(211);
  await shot('deck');
  await reach(327);
  await shot('merge');
  await reach(430);
  await shot('highway');
  const run=await page.evaluate(()=>window.roadCheck);
  console.log(dir,run,errors);
  await writeFile(join(dir,'results.json'),JSON.stringify(run,null,2));
  assert.ok(run.contacts>0&&run.peak>7&&run.maxOffset<2.175);
  assert.ok(!run.onRamp&&Math.abs(run.lane)<6.65);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
