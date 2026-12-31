import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5174';
const dir=await mkdtemp(join(tmpdir(),'roadfinity-flyover-'));
console.log(dir);
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
  page.on('requestfailed',r=>errors.push(r.url()));
  const cue=page.locator('#flyover');
  const waitFor=(d)=>page.waitForFunction(km=>parseFloat(document.querySelector('#distance').textContent)>=km,d);
  async function capture(name){
    await page.screenshot({path:join(dir,name+'.jpg'),quality:94});
    console.log(name,await page.innerText('#distance'),await page.innerText('#speed'),
      await cue.isVisible()?await cue.innerText():'mainline',await page.innerText('#survival'));
    assert.deepEqual(errors,[]);
  }
  const mode=process.argv[2]||'infinite';
  await page.goto(base+'/play.html?debug&mode='+mode+'&seed='+(process.argv[3]||'alpine'));
  await page.waitForSelector('#start:enabled');
  await page.selectOption('#graphics-quality',process.argv[4]||'Medium');
  await page.click('#start');
  await waitFor(.04);
  await page.keyboard.down('d');
  await cue.getByText(/Straighten/).waitFor({timeout:12000});
  await page.keyboard.up('d');
  await capture('exit');
  await cue.getByText('Climbing ramp').waitFor({timeout:12000});
  await waitFor(.15);
  await capture('ramp');
  await waitFor(.22);
  assert.match(await cue.innerText(),/Overbridge/);
  await capture('bridge');
  await waitFor(.29);
  await capture('descent');
  await cue.getByText(/Merge right/).waitFor({timeout:18000});
  await page.keyboard.press('d',{delay:450});
  await capture('merge');
  await waitFor(.41);
  assert.equal(await cue.isVisible(),false);
  await capture('back');
  console.log(await page.innerText('#telemetry'));
  await page.keyboard.press('Escape');
  await page.click('#restart');
  await waitFor(.01);
  assert.ok(parseFloat(await page.innerText('#distance'))<.05);
  await waitFor(.22);
  assert.equal(await cue.isVisible(),false);
  await capture('underpass');
  console.log('Flyover and through route passed');
}finally{await browser.close();}
