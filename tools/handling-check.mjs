import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp} from 'node:fs/promises';
import sharp from 'sharp';

const base=process.env.ROADFINITY_URL||'http://127.0.0.1:4173';
const dir=await mkdtemp(join(tmpdir(),'roadfinity-handling-'));
console.log(dir);
const browser=await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
  page.on('console',m=>{if(m.type()==='error'||/fallback traffic|unavailable/i.test(m.text()))errors.push(m.text());});
  async function shot(name){
    const capture=await page.screenshot({path:join(dir,name+'.jpg'),quality:91});
    // Exclude HUD and telemetry. A clear colour with a live HUD can pass
    // input and timing checks even when the scene has vanished.
    const pixels=await sharp(capture).extract({left:410,top:280,width:420,height:310}).greyscale().raw().toBuffer();
    let edges=0;
    for(let i=1;i<pixels.length;i++)if(Math.abs(pixels[i]-pixels[i-1])>12)edges++;
    assert.ok(edges>120,name+' scene missing, only '+edges+' edges');
  }
  const key=page.keyboard;
  async function drive(mode,tier){
    await page.goto(base+'/play.html?seed=alpine&debug&mode='+mode);
    await page.waitForSelector('#start:enabled');
    await page.selectOption('#graphics-quality',tier);
    await page.click('#start');
    await page.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)>66);
    assert.deepEqual(errors,[]);
  }
  await drive('relax','Medium');
  await key.down('s');
  await page.waitForFunction(()=>document.querySelector('#gear').textContent==='R');
  await page.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)>4);
  await key.up('s');
  await key.down('a');
  await page.waitForFunction(()=>document.querySelector('#telemetry').textContent.includes('FL  -'));
  await shot('reverse');
  await key.up('a');
  await key.down('d');
  await page.waitForFunction(()=>{
    const t=document.querySelector('#telemetry').textContent;
    const angles=t.match(/FL  ([-.0-9]+)°   FR  ([-.0-9]+)/);
    return angles&&Number(angles[2])>Number(angles[1])&&Number(angles[1])>1;
  });
  await key.up('d');
  await key.down('w');
  await page.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)>90);
  await key.up('w');
  await key.press('l');await key.press('h',{delay:150});
  assert.equal(await page.locator('#beam').isVisible(),true);
  await key.down('Space');
  await page.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)<78);
  await key.up('Space');
  await shot('approach');
  await key.press('c');await page.waitForTimeout(500);await shot('cockpit');
  await key.press('Escape');
  await page.waitForSelector('#restart');
  await page.click('#restart');
  await page.waitForFunction(()=>document.querySelector('#gear').textContent!=='R');
  assert.ok(parseFloat(await page.innerText('#distance'))<.04);
  await drive('storm','Medium');
  await page.waitForTimeout(7800);
  console.log(await page.innerText('#telemetry'));
  await shot('rain');
  await drive('infinite','Low');
  const inspect=page.locator('#collision-debug');
  await key.press('F3');
  await page.getByText(/Colliders → top view/).waitFor();
  assert.match(await inspect.innerText(),/Rail gap\s+\d+\.\d+ m/);
  await shot('colliders');
  await key.press('F3');
  await page.getByText(/Top view → off/).waitFor();
  await shot('top-down');
  await key.press('F3');
  await inspect.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  const client=await page.context().newCDPSession(page);
  const samples=[];
  for(let i=0;i<5;i++){
    const sample=await page.evaluate(()=>new Promise(resolve=>{
      const start=performance.now();
      let frames=0;
      function tick(t){
        frames++;
        if(t-start<5000)return requestAnimationFrame(tick);
        resolve({fps:+(1000*frames/(t-start)).toFixed(1),distance:parseFloat(document.querySelector('#distance').textContent)});
      }
      requestAnimationFrame(tick);
    }));
    await client.send('HeapProfiler.collectGarbage');
    sample.heapMB=Math.round((await client.send('Runtime.getHeapUsage')).usedSize/1e6);
    samples.push(sample);console.log(sample);
    if(i===0)await shot('traffic');
    if(i===1)await shot('crossing');
    assert.deepEqual(errors,[]);
    assert.ok(await page.locator('#pause').isVisible());
    if(i>0)assert.ok(sample.distance>samples[i-1].distance);
  }
  assert.ok(samples.at(-1).heapMB<samples[1].heapMB+15,'Check retained heap growth');
  console.log('Chrome',browser.version(),'handling and memory checks passed');
}finally{await browser.close();}
