import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:4173',duration=Number(process.argv[2]||1200);
const browser=await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']});
try{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  p.on('console',m=>{if(m.type()==='error'||/fallback|unavailable/i.test(m.text())){errors.push(m.text());console.error(m.text())}});
  await p.goto(base+'/settings/');
  await p.locator('select').first().selectOption('Low');
  await p.goto(base+'/play.html?mode=relax&seed=endurance');
  await p.waitForSelector('#start:enabled',{timeout:90000});
  console.log(browser.version(),await p.locator('canvas').first().evaluate(c=>{
    const gl=c.getContext('webgl2'),debug=gl.getExtension('WEBGL_debug_renderer_info');
    return [c.width,c.height,debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)];
  }));
  await p.click('#start');
  await p.keyboard.down('w');
  const start=Date.now();
  let km=0;
  while(Date.now()-start<duration*1000){
    const sample=await p.evaluate(ms=>new Promise(resolve=>{
      let frames=0;
      const begin=performance.now();
      function tick(){
        frames++;
        const elapsed=performance.now()-begin;
        if(elapsed<ms)return requestAnimationFrame(tick);
        resolve({fps:+(frames*1000/elapsed).toFixed(2),heapMB:Math.round(performance.memory.usedJSHeapSize/1e6),
          distance:parseFloat(document.querySelector('#distance').textContent),speed:parseFloat(document.querySelector('#speed').textContent)});
      }
      requestAnimationFrame(tick);
    }),Math.min(duration*1000,30000));
    console.log(Math.round((Date.now()-start)/1000),sample);
    assert.ok(sample.distance>km);km=sample.distance;
    assert.deepEqual(errors,[]);
  }
}finally{await browser.close()}
