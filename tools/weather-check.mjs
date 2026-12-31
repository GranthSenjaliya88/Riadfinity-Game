import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const out=await mkdtemp(join(tmpdir(),'roadfinity-weather-'));
console.log(out);
const browser=await chromium.launch({channel:'chrome'});
try{
  const p=await browser.newPage({viewport:{width:1024,height:700}});
  const errors=[];
  p.on('response',res=>{if(res.status()>=400)console.log(res.status(),res.url())});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const base='http://127.0.0.1:5173';
  await p.goto(base+'/tests/audio.html');
  await p.locator('pre').filter({hasText:/combinations|FAIL/}).waitFor({timeout:120000});
  console.log(await p.innerText('pre'));
  assert.match(await p.innerText('pre'),/PASS 50 combinations/);
  await p.goto(base+'/settings/');
  await p.locator('select').first().selectOption('Medium');
  await p.goto(base+'/play.html?mode=relax');

  await p.waitForSelector('#start:enabled',{timeout:90000});
  const choices=await p.locator('#weather-preview option').allTextContents();
  assert.ok(choices.length>=10);
  for(const [i,name] of choices.entries()){
    if(!i)continue;
    await p.selectOption('#weather-preview',String(i-1));
    await p.click(i===1?'#start':'#restart');
    // Cruise until at least 180 m. At up to 75 km/h that includes the full seven-second blend.
    await p.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>=.18,null,{timeout:60000});
    await p.screenshot({path:join(out,i+'-'+name+'.jpg')});
    const status=await p.textContent('#conditions');
    console.log(name,status,await p.textContent('#distance'));
    assert.ok(status.includes(name));
    assert.deepEqual(errors,[]);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#restart');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
