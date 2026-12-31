import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';

const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5174';
const {recordings}=JSON.parse(readFileSync('audio_sources.json'));
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[],received=new Set(),banks=new Set();
  page.setDefaultTimeout(12000);
  page.on('response',r=>{
    if(r.status()>=400)errors.push([r.status(),r.url()]);
    else if(r.url().endsWith('.wav'))received.add(r.url());
    else if(r.url().endsWith('.flac'))banks.add(r.url());
  });
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/tests/vehicle-audio.html');
  await page.tap('#play');
  for(const id of ['bugatti','gtr']){
    await page.selectOption('#car',id);
    await page.locator('#status').filter({hasText:id==='gtr'?/Recorded start/:/idle/}).waitFor();
    for(const [key,value] of [['rpm',6000],['throttle',100]]){
      await page.locator('#'+key).evaluate((input,v)=>{
        input.value=v;input.dispatchEvent(new Event('input'));
      },value);
    }
    await page.locator('#status').filter({hasText:/on ~/}).waitFor();
    await page.tap('#up');
    await page.locator('#status').filter({hasText:/upshift|transition/}).waitFor();
    await page.locator('#status').filter({hasNotText:/upshift|transition/}).waitFor();
    await page.tap('#down');
    assert.match(await page.innerText('#gear'),/^1/);
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  }
  await page.tap('#play');
  assert.equal(await page.innerText('#status'),'Stopped');
  assert.equal(banks.size,2);
  assert.equal(received.size,0);
  assert.deepEqual(errors,[]);
  console.log('PASS touch viewport, playback, switch, upshift, downshift, stop and both FLAC banks');
  // Optional local listening renders. No music or remote uploads.
  if(process.argv.includes('--listen')){
    mkdirSync('.roadfinity',{recursive:true});
    for(const id of ['bugatti','gtr']){
      const pcm=await page.evaluate(async id=>{
        const {sprint}=await import('/tests/engine-render.js');
        const data=(await sprint(id)).getChannelData(0);
        const integers=Int16Array.from(data,x=>Math.round(x*32767));
        let str='';
        const bytes=new Uint8Array(integers.buffer);
        for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
        return btoa(str);
      },id);
      writeFileSync('.roadfinity/'+id+'.pcm',Buffer.from(pcm,'base64'));
    }
  }
  // Simulate a browser without FLAC decoding, keeping native WAV decoding.
  await page.addInitScript(()=>{
    const decode=BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData=function(data){
      if(new DataView(data).getUint32(0)===0x664c6143)return Promise.reject(Error('No FLAC'));
      return decode.call(this,data);
    };
  });
  await page.reload();
  await page.tap('#play');
  await page.locator('#status').filter({hasText:/idle/}).waitFor();
  await page.selectOption('#car','gtr');
  await page.locator('#status').filter({hasText:/Recorded start|idle ~835/}).waitFor();
  assert.equal(received.size,recordings.length);
  assert.deepEqual(errors,[]);
  console.log('PASS PCM fallback for all',received.size,'clips');
}finally{await browser.close()}
