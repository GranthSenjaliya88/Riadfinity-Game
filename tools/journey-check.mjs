import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome'});
const base=process.env.ROADFINITY_URL||'http://127.0.0.1:4173';
try{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.goto(base+'/settings/');
  const panel=p.locator('.options');
  await panel.waitFor();
  for(const select of await panel.locator('select').all()){
    for(const option of await select.locator('option').all())await select.selectOption(await option.textContent());
  }
  for(const slider of await panel.locator('input[type=range]').all())await slider.press('ArrowLeft');
  for(const toggle of await panel.locator('input[type=checkbox]').all())await toggle.click();
  await panel.locator('select').first().selectOption('Low');
  const values=()=>panel.locator('input, select').evaluateAll(items=>items.map(el=>el.type==='checkbox'?el.checked:el.value));
  const expected=await values();
  await p.reload();await panel.waitFor();
  assert.deepEqual(await values(),expected);
  console.log('Saved settings',expected);
  await p.goto(base+'/play.html?mode=infinite&seed=alpine');
  await p.waitForSelector('#start:enabled',{timeout:90000});
  let earned=0,record=0;
  for(let drive=0;drive<8&&earned<5;drive++){
    if(drive===0)await p.click('#start');
    await p.keyboard.down('w');
    await p.waitForSelector('#summary',{timeout:150000});
    await p.keyboard.up('w');
    const summary=await p.locator('#summary strong').allTextContents();
    console.log('Crash',summary);
    assert.equal(summary.length,4);
    earned+=Number(summary[2].replace(/\D/g,''));
    record=Math.max(record,parseFloat(summary[0]));
    assert.ok(parseFloat(summary[0])>0);
    assert.equal(await p.locator('.placement').count(),0);
    await p.getByRole('button',{name:/DRIVE AGAIN/i}).click();
    await p.waitForSelector('#pause');
    assert.equal(await p.locator('#summary').isVisible(),false);
    assert.ok(parseFloat(await p.textContent('#distance'))<.04);
  }
  await p.keyboard.press('Escape');
  await p.click('a[href="/garage/"]');
  await p.getByText(/Drag to rotate/).waitFor();
  const wallet=async()=>Number((await p.innerText('.coins')).trim());
  assert.equal(await wallet(),earned);
  assert.ok(earned>=5);
  if(await wallet()>=5){
    const before=await wallet();
    await p.locator('.part button').first().click();
    await p.reload();await p.waitForSelector('.part');
    assert.equal(await wallet(),before-5);
    assert.match(await p.locator('.part small').first().innerText(),/1\/5/);
    console.log('Upgrade persisted');
  }
  await p.goto(base+'/records/');
  await p.waitForSelector('.records');
  assert.equal(await p.locator('.records h3').first().textContent(),record.toFixed(2)+' km');
  assert.deepEqual(errors,[]);
  console.log('Restart, wallet and distance record passed');
}finally{await browser.close()}
