import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

// Short, repeatable traffic samples. Browser frame callbacks include main-thread stalls.
const browser=await chromium.launch({channel:'chrome'});
const base=process.env.ROADFINITY_URL||'http://127.0.0.1:4173';
try{
  for(const [quality,mobile] of [['Low',false],['Medium',false],['High',false],['Auto',true]]){
    const p=await browser.newPage({
      viewport:mobile?{width:844,height:390}:{width:1280,height:720},
      isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1
    });
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    await p.goto(base+'/settings/');
    await p.locator('select').first().selectOption(quality);
    const start=Date.now();
    await p.goto(base+'/play.html?mode=storm&seed=benchmark');
    await p.waitForSelector('#start:enabled',{timeout:90000});
    const readyMs=Date.now()-start;
    await p.click('#start');
    await p.waitForTimeout(3000);
    const sample=await p.evaluate(()=>new Promise(resolve=>{
      const start=performance.now(),frames=[];
      let last=start;
      function tick(){
        const time=performance.now();
        frames.push(time-last);
        last=time;
        if(time-start<12000)return requestAnimationFrame(tick);
        const c=document.querySelector('canvas');
        frames.sort((a,b)=>a-b);
        resolve({buffer:[c.width,c.height],fps:+(1000*frames.length/(time-start)).toFixed(2),
          p95ms:+frames[Math.floor(frames.length*.95)].toFixed(1),
          distance:document.querySelector('#distance').textContent,
          weather:document.querySelector('#conditions').textContent});
      }
      requestAnimationFrame(tick);
    }));
    console.log(quality,mobile?'emulated phone':'desktop',readyMs,sample);
    assert.deepEqual(errors,[]);
    assert.ok(parseFloat(sample.distance)>0);
    assert.match(sample.weather,/Thunderstorm/);
    await p.close();
  }
}finally{await browser.close()}
