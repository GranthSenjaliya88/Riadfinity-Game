import {chromium} from 'playwright-core';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5184';
const browser=await chromium.launch({channel:'chrome'});
const out='graphics-review/traffic/drive';
await mkdir(out,{recursive:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[],results=[];
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  page.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID|WebGL: INVALID|fallback traffic|secondary asset|unavailable/i.test(m.text())){
      errors.push(m.text());console.log(m.text().slice(0,500));
    }
  });
  const gameplay=process.argv.includes('--gameplay');
  if(gameplay)await page.addInitScript(()=>{
    // Start directly in the measured preset, avoiding an Auto to Medium
    // shader change on the first frame of the first run.
    localStorage.setItem('roadfinity-progress-v1',JSON.stringify({settings:{graphics:'Medium'}}));
  });
  const repeated=gameplay||process.argv.includes('--repeat');
  for(const mode of ['infinite','storm']){
    const begin=Date.now();
    await page.goto(base+'/play.html?seed=alpine&mode='+mode+(gameplay?'&frameStats':''));
    await page.waitForSelector('#start:enabled');
    const ready=Date.now()-begin;
    await page.selectOption('#graphics-quality','Medium');
    await page.click('#start');
    if(!gameplay)await page.keyboard.press('F6');
    for(let attempt=0;attempt<(repeated?3:1);attempt++){
      if(attempt){
        await page.keyboard.press('Escape');
        await page.click('#restart');
        await page.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)<.05);
      }
      if(!gameplay)await page.waitForFunction(()=>document.querySelector('#traffic-inspection')?.textContent.includes('NEAREST'));
      await page.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>=.065);
      const sample=await page.evaluate(async()=>{
        const frames=[],counts=[];
        const canvas=document.querySelector('#game canvas');
        const gl=canvas.getContext('webgl2'),info=gl.getExtension('WEBGL_debug_renderer_info');
        const gpu=info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
        const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
        let start=await next(),t=start;
        while(t-start<4000){
          const n=await next();
          frames.push(n-t);t=n;
          if(canvas.activeTraffic)counts.push(canvas.activeTraffic());
        }
        frames.sort((a,b)=>a-b);
        return {gpu,fps:1000*frames.length/(t-start),p95:frames[Math.floor(.95*frames.length)],
          p99:frames[Math.floor(.99*frames.length)],worst:frames.at(-1),buffer:[canvas.width,canvas.height],
          active:counts.length?[Math.min(...counts),Math.max(...counts)]:undefined,
          panel:document.querySelector('#traffic-inspection').textContent,km:parseFloat(document.querySelector('#distance').textContent)};
      });
      results.push({mode,attempt,ready:attempt?null:ready,...sample});
      console.log(mode,attempt,sample.fps,sample.p95,sample.active,sample.gpu);
      assert.ok(sample.km>.1);
      if(gameplay){
        assert.deepEqual(sample.buffer,[1280,720]);
        assert.ok(sample.active?.[1]>=50);
      }
    }
    if(repeated){
      assert.deepEqual(errors,[]);
      continue;
    }
    await page.screenshot({path:out+'/'+mode+'.png'});
    await page.keyboard.press('F6');
    await page.waitForSelector('#traffic-inspection',{state:'hidden'});
    await page.keyboard.press('Escape');
    await page.waitForSelector('#restart');
    await page.selectOption('#graphics-quality','High');
    await page.click('#restart');
    await page.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>.035);
    await page.screenshot({path:out+'/'+mode+'-high.png'});
    assert.deepEqual(errors,[]);
  }
  await writeFile(out+(gameplay?'/gameplay.json':repeated?'/repeat.json':'/results.json'),JSON.stringify(results,null,2));
}finally{await browser.close()}
