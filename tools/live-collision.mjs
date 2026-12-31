// Isolated keyboard drive. Observe the game's interpolated model transforms
// after drawing, without setting any vehicle, simulation or traffic state.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5174';
const stage=process.argv[2]||'after',dir=join(tmpdir(),'roadfinity-final',stage);
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
console.log(dir);
try{
  const page=await browser.newPage({viewport:{width:1440,height:810}});
  const errors=[];
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  page.on('console',m=>{if(m.type()==='error'||/fallback traffic|unavailable/i.test(m.text()))errors.push(m.text())});
  await page.route(/\/src\/main\.js(\?|$)/,async route=>{
    const res=await route.fetch();
    const source=await res.text();
    const probe=`
    const record=window.sample??={count:0,maxRoll:0,travel:0};
    record.count=Math.max(record.count,result?.count??0);
    record.maxRoll=Math.max(record.maxRoll,Math.abs(render.body.roll));
    record.travel=Math.max(record.travel,...render.wheels.map(w=>Math.abs(w.road)));
    record.distance=render.s;
    const hit=motion.contactEvents.find(e=>e.state==='enter'&&e.kind==='vehicle');
    const other=traffic.find(o=>o.visible&&o.userData.contact);
    if(hit&&other&&!record.hit){
      const a={x:player.position.x,z:3-player.position.z,h:-render.roadYaw-render.yaw};
      const b={x:other.position.x,z:3-other.position.z,h:-other.rotation.y};
      const gap=sweep(vehicle.bounds.collider,a,a,other.userData.collider,b,b,1).gap;
      record.hit={gap,elapsed,alpha,lane:render.lane,at:render.s,toi:hit.time,closing:hit.closing,
        contactTime:hit.at,displayTime:elapsed-(1-alpha)/120};
    }`;
    const js="import {sweep} from '/src/collider.js';\n"+source
      .replace('survival.draw(render.s,alpha);','survival.draw(render.s,alpha);'+probe)
      .replace('else present(weather.value,Math.abs(speed));',`else present(weather.value,Math.abs(speed));
        if(window.sample?.hit&&!window.sample.canvas)window.sample.canvas=renderer.domElement.toDataURL('image/png');`);
    await route.fulfill({response:res,body:js});
  });
  const shot=async name=>page.screenshot({path:join(dir,name+'.jpg'),quality:94});
  await page.goto(base+'/play.html?seed=try19&colliders&mode=infinite');
  await page.waitForSelector('#start:enabled');
  await page.selectOption('#graphics-quality','Low');
  await page.click('#start');
  await page.keyboard.press('F3');
  await page.getByText(/Top view → off/).waitFor();
  if(stage==='armed')await page.keyboard.press('Shift+F4');
  await page.waitForFunction(()=>window.sample?.distance>21);
  await page.keyboard.down('w');
  await page.waitForFunction(()=>window.sample?.distance>62);
  await shot('approach');
  try{
    await page.waitForFunction(()=>window.sample?.canvas||window.sample?.hit&&document.querySelector('#overlay').dataset.screen==='over',null,{timeout:14000});
  }finally{
    await page.keyboard.up('w');
    const {canvas,...data}=await page.evaluate(()=>window.sample);
    if(canvas)await writeFile(join(dir,'first-contact.png'),Buffer.from(canvas.split(',')[1],'base64'));
    console.log(data,errors);
    await writeFile(join(dir,'drive.json'),JSON.stringify(data,null,2));
    await shot('drive');
  }
  if(!stage.startsWith('before')){
    if(stage!=='armed')await page.keyboard.press('F4');
    await page.waitForSelector('#impact-review:visible');
    await page.waitForFunction(()=>Number(document.querySelector('#impact-review input').value)>.1);
    const stopped=await page.evaluate(()=>window.sample.distance);
    await page.keyboard.press('Space');
    await shot('review');
    await page.getByText('Impact frame',{exact:true}).click();
    await shot('impact');
    const details=await page.innerText('#impact-review');
    console.log(details);
    assert.match(details,/3.00 s clip/);
    assert.match(details,/0.0000 m/);
    await page.keyboard.press('ArrowLeft');
    assert.match(await page.innerText('#impact-review'),/0.0083 s/);
    await page.keyboard.press('ArrowRight');
    assert.equal(stopped,await page.evaluate(()=>window.sample.distance));
    await page.keyboard.press('F4');
    await page.locator('#impact-review').waitFor({state:'hidden'});
    await page.waitForFunction(s=>window.sample.distance>s,stopped);
    // A later frame can already be separating. Test the actual timing
    // relative to the substep as well as the residual visible distance.
    const hit=await page.evaluate(()=>window.sample.hit);
    assert.ok(hit.displayTime>=hit.contactTime-1e-9);
    assert.ok(hit.gap<.01);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
