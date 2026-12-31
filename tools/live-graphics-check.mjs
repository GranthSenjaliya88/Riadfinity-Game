import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const base='http://127.0.0.1:4173';
const browser=await chromium.launch({channel:process.argv[2]||'chrome'});
try{
  for(const mobile of [false,true]){
    const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1100,height:680},
      isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1});
    const errors=[];
    let loads=0;
    p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    p.on('response',r=>{if(r.url().endsWith('/api/vehicle'))loads++});
    p.on('console',m=>{
      if(m.type()==='error'||/GL_INVALID|WebGL: INVALID|fallback traffic|detail unavailable/i.test(m.text())){
        if(!errors.includes(m.text())){console.error(m.text());errors.push(m.text())}
      }
    });
    await p.goto(base+'/settings/');
    await p.locator('select').first().selectOption('Low');
    const mode=mobile?'relax':'storm';
    await p.goto(base+'/play.html?mode='+mode+'&seed=graphics');
    await p.waitForSelector('#start:enabled',{timeout:90000});
    const canvas=await p.locator('#game canvas').elementHandle();
    const state=()=>p.evaluate(()=>['#distance','#speed','#survival','#conditions','#view span','.day-clock']
      .map(s=>document.querySelector(s).textContent));
    const quality=p.locator('#graphics-quality');
    await p.click('#start');
    await p.click('#view');
    await p.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>=.04);
    for(const preset of ['High','Ultra','Low','Medium','Auto','Low','High']){
      if(mobile)await p.tap('#pause');else await p.keyboard.press('Escape');
      await p.waitForSelector('#restart');
      const before=await state();
      await quality.selectOption(preset);
      await p.waitForTimeout(350);
      assert.deepEqual(errors,[]);
      assert.match(await p.textContent('#graphics-status'),/Applied/);
      assert.deepEqual(await state(),before);
      assert.equal(await canvas.evaluate(c=>c.isConnected),true);
      const width=await canvas.evaluate(c=>c.width);
      if(preset==='Low')assert.equal(width,Math.floor(p.viewportSize().width*.78));
      if(['High','Ultra'].includes(preset))assert.ok(width>=p.viewportSize().width);
      if(mobile)await p.tap('#start');else await p.click('#start');
      await p.waitForFunction(prev=>parseFloat(document.querySelector('#distance').textContent)>prev,parseFloat(before[0]));
      const after=await state();
      assert.equal(after[4],before[4]);
      assert.equal(loads,1);
      console.log(mode,preset,width,after.join(' | '));
    }
    await p.waitForTimeout(600);
    assert.deepEqual(errors,[]);
    await p.goto(base+'/settings/');
    assert.equal(await p.locator('select').first().inputValue(),'High');
    await p.close();
  }
}finally{await browser.close()}
