import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5174';
const stage=process.argv[2]||'after';
const dir=join(tmpdir(),'roadfinity-final','track-'+stage);
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
console.log(dir);
try{
  const page=await browser.newPage({viewport:{width:1440,height:810}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  page.on('console',m=>{
    if(m.text().startsWith('RESULT'))console.log(m.text());
    if(m.type()==='error'||/fallback traffic|unavailable/i.test(m.text()))errors.push(m.text());
  });
  await page.exposeFunction('capture',name=>page.screenshot({path:join(dir,name+'.png')}).then(()=>true));
  await page.route(/\/src\/main\.js(\?|$)/,route=>route.fulfill({contentType:'application/javascript',body:"import '/tools/track-drive.js'"}));
  await page.goto(base+'/play.html');
  await page.waitForFunction(()=>window.track,null,{timeout:60000});
  await page.keyboard.press('F3');
  if(stage.startsWith('flyover')){
    const runs=await page.evaluate(async()=>{
      const rows=[];
      for(const key of ['fork','main','merge'])rows.push(await track.flyover(key));
      for(const key of ['ramp','under'])rows.push(await track.roads(key));
      return rows;
    });
    await writeFile(join(dir,'results.json'),JSON.stringify(runs,null,2));
    console.log(runs.slice(0,3));
    if(stage!=='flyover-before'){
      for(const row of runs.slice(0,3)){
        assert.ok(row.shot&&row.first&&row.worst<(row.kind==='main'?6:2.175),row.kind);
      }
      assert.ok(runs.slice(3).every(r=>r.s>=440&&r.hits===0));
      assert.ok(runs[3].peak>7&&runs[4].peak===0);
    }
    assert.deepEqual(errors,[]);
  }else await collisionChecks(page,errors);
}finally{await browser.close()}

async function collisionChecks(page,errors){
  const runs=await page.evaluate(async stage=>{
    const rows=[await track.drive('impact',150)];
    if(stage!=='before'){
      for(const speed of [100,150,200,250])for(const kind of ['pass','gap'])rows.push(await track.drive(kind,speed));
      for(const kind of ['opposing','fence','median','ramp','under'])rows.push(await track.roads(kind));
      rows.push({kind:'gallery',...await track.gallery()});
    }
    return rows;
  },stage);
  await writeFile(join(dir,'results.json'),JSON.stringify(runs,null,2));
  assert.equal(runs[0].hits,1);
  if(stage!=='before'){
    assert.ok(runs[0].shownGap<.002);
    for(const row of runs.slice(1,9)){
      assert.equal(row.hits,0);assert.equal(row.health,100);
      assert.ok(row.passes>=(row.kind==='gap'?2:1));
      assert.ok(Math.abs(row.speed-row.passing)<2);
      assert.ok(row.targets.every(v=>v>0)&&row.peak>=50);
    }
    const [opposing,fence,median,ramp,under,gallery]=runs.slice(9);
    assert.ok(opposing.oncoming&&opposing.hits===1);
    assert.ok(fence.releaseMs<400&&fence.awayGap>0&&fence.releaseSpeed>95);
    assert.ok(median.hits===0&&median.lane< -21&&median.yaw>=Math.PI);
    assert.ok(ramp.peak>7&&ramp.hits===0&&under.hits===0&&under.peak===0);
    assert.ok(gallery.models.every(m=>m.player||m.delta<.002));
    assert.equal(gallery.busShift,0);
  }
  assert.deepEqual(errors,[]);
}
