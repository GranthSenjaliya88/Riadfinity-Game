import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';

const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5173';
const folder=await mkdtemp(join(tmpdir(),'roadfinity-audio-'));
const browser=await chromium.launch({channel:'chrome'});
console.log(browser.version(),folder);
const page=await browser.newPage({viewport:{width:1024,height:600}});
const errors=[];
page.setDefaultTimeout(60000);
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
const shot=id=>page.screenshot({path:join(folder,id+'.jpg'),quality:88});
const debug=page.locator('#audio-debug');
// A passive probe after the last processing node, with no second speaker path.
await page.addInitScript(()=>{
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(out,...rest){
    if(out===this.context.destination&&this.context instanceof AudioContext){
      const meter=this.context.createAnalyser(),data=new Float32Array(1024);
      meter.fftSize=data.length;
      connect.call(this,meter);
      window.signal=()=>{
        meter.getFloatTimeDomainData(data);
        return {state:this.context.state,peak:data.reduce((p,x)=>Math.max(p,Math.abs(x)),0)};
      };
    }
    return connect.call(this,out,...rest);
  };
});
async function check(pattern){
  await debug.filter({hasText:pattern}).waitFor();
  console.log((await debug.innerText()).replaceAll('\n','  '));
  assert.deepEqual(errors,[]);
}
try{
  await page.goto(base+'/tests/audio.html');
  const results=page.locator('pre');
  await results.filter({hasText:/combinations|FAIL/}).waitFor({timeout:120000});
  console.log(await results.innerText());
  assert.match(await results.innerText(),/PASS 50 combinations/);
  await page.goto(base+'/settings/');
  await page.locator('select').first().selectOption('Low');
  for(const car of ['bugatti','gtr']){
    await page.goto(base+'/garage/');
    const choice=page.getByRole('button',{name:car==='bugatti'?/Bugatti/:/GT-R/});
    await choice.click();
    await page.getByText(/Drag to rotate/).waitFor();
    await page.goto(base+'/play.html?mode=relax&seed=audio&audioDebug');
    await page.waitForSelector('#start:enabled');
    assert.equal(await debug.count(),0);
    assert.equal(await page.evaluate(()=>!!window.signal),false);
    await page.click('.mixer summary');
    await page.selectOption('.mix-panel select',car==='bugatti'?'High':'Low');
    await shot(car+'-mixer');
    await page.click('.mixer summary');
    await page.click('#start');
    await check(car==='bugatti'?/Bugatti Chiron/:/GT-R NISMO/);
    await check(/Engine -[1-4]\d\.\d dBFS/);
    await page.keyboard.down('w');
    await check(/Throttle (9\d|100)%/);
    await page.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)>98);
    await page.waitForFunction(()=>window.signal().peak>.003);
    await shot(car+'-power');
    await page.keyboard.up('w');
    await check(/Throttle [0-5]%/);
    for(const name of ['Cockpit','Hood','Low rear','Cinematic','Bumper','Chase']){
      await page.keyboard.press('c');
      await check(name);
      if(name==='Cockpit')await shot(car+'-inside');
    }
    await page.keyboard.down('s');
    await check(/RPM\s+R\s/);
    await page.keyboard.up('s');
    await shot(car+'-reverse');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#restart');
    await page.waitForFunction(()=>window.signal().state==='suspended');
    await page.click('.mixer summary');
    const master=page.locator('.mix-panel input').first();
    await master.press('Home');
    await page.click('.mixer summary');
    await page.click('#start');
    await page.waitForFunction(()=>window.signal().state==='running'&&window.signal().peak<.0001);
    await page.click('#pause');
    await page.click('.mixer summary');
    await master.press('End');
    await page.click('.mixer summary');
    await page.click('#restart');
    await check(/RPM\s+D\d/);
    await page.waitForFunction(()=>window.signal().peak>.003);
    assert.equal(await debug.count(),1);
    await shot(car+'-restart');
  }
  await page.goto(base+'/play.html?mode=storm&seed=audio&audioDebug');
  await page.waitForSelector('#start:enabled');
  await page.click('#start');
  await check(/wet\s+Traffic [1-2]/);
  await shot('storm');
  assert.deepEqual(errors,[]);
  console.log('PASS gesture, driving, six views, reverse, suspend, mute, restart, profile change and wet traffic');
}catch(error){
  console.error(errors);
  await shot('failure');
  throw error;
}finally{await browser.close();}
