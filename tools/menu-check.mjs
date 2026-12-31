import {chromium} from 'playwright-core';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const p=await browser.newPage({viewport:{width:1054,height:794}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
  const base='http://127.0.0.1:4173';
  await p.goto(base+'/settings/');
  await p.locator('select').first().selectOption('Low');
  await p.goto(base+'/play.html?mode='+(process.argv[2]||'infinite'));
  await p.waitForSelector('#start:enabled',{timeout:90000});
  const capture=async name=>p.screenshot({path:join(tmpdir(),'rfmenu-'+name+'.jpg'),quality:88});
  for(const [width,height] of [[1054,794],[1440,810],[390,844],[844,390],[320,640]]){
    await p.setViewportSize({width,height});
    await p.waitForTimeout(250);
    await capture(width);
    console.log(width,await p.locator('#overlay').evaluate(el=>[el.scrollWidth,el.scrollHeight]));
  }
  await p.setViewportSize({width:1054,height:794});
  await p.click('.mixer summary');
  await p.locator('.mix-panel input').first().press('ArrowLeft');
  assert.match(await p.innerText('#master-value'),/64%/);
  await capture('sound');
  await p.keyboard.press('Escape');
  await p.click('#shake');
  await p.locator('#height').press('ArrowRight');
  await p.click('#start');
  await p.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>.01);
  await p.click('#pause');
  await p.waitForSelector('#restart');
  await capture('pause');
  await p.selectOption('#graphics-quality','Medium');
  await p.click('#start');
  await p.waitForSelector('#pause');
  await p.keyboard.press('Escape');
  await p.click('#restart');
  await p.waitForSelector('#pause');
  assert.deepEqual(errors,[]);
  console.log('Menu checks passed');
}finally{await browser.close()}
