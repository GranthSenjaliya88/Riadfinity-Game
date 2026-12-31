import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
const directory='graphics-review/traffic/drive';
const label=process.argv[2]??'profile';
if(!/^[a-z0-9-]+$/i.test(label))throw Error('Use a simple profile label');
await mkdir(directory,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
try{
const page=await browser.newPage({viewport:{width:1280,height:720}});
page.setDefaultTimeout(120000);
page.on('pageerror',e=>console.log(e.message));
page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))});
await page.addInitScript(()=>localStorage.setItem('roadfinity-progress-v1',JSON.stringify({settings:{graphics:'Medium'}})));
// Instrument the dev response only, keeping timing calls out of shipped code.
await page.route(/\/src\/main\.js(\?|$)/,async r=>{
 const res=await r.fetch();
 let s=await res.text();
 for(const [marker,part] of [['const frameData=', 'sim'],['vehicle.update(render)','world'],['survival.detail?.','fleet'],['weather.draw(render','weather'],['else present(weather.value','display']]){
  if(!s.includes(marker))throw Error(marker);
  s=s.replace(marker,part==='display'?'else {mark("display");present(weather.value':'mark("'+part+'");'+marker);
 }
 s=s.replace('Math.abs(speed));\n    idleDirty=true;', 'Math.abs(speed));mark("finish");}\n    idleDirty=true;');
 s=s.replace('function frame(now){','window.samples=[]; let times;function mark(k){times[k]=performance.now()}function frame(now){times={now};window.samples.push(times);');
 if(!s.includes('mark("finish")'))throw Error('Profile marker missing');
 await r.fulfill({response:res,body:s});
});
for(const mode of ['storm','infinite']){
 await page.goto('http://127.0.0.1:5184/play.html?seed=alpine&mode='+mode+'&trafficStats&frameStats');
 await page.click('#start');
 await page.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>=.065);
 const result=await page.evaluate(async()=>{
 window.samples=[];
 const panels=new Set(),counts=new Set();
 let start=performance.now();
 while(performance.now()-start<9500){
 await new Promise(requestAnimationFrame);
 panels.add(document.querySelector('#traffic-inspection').textContent.split('\n')[1]);
 counts.add(document.querySelector('#game canvas').activeTraffic());
 }
 let frames=window.samples.filter(f=>f.finish);
 if(frames.length<2)throw Error('No complete frames');
 const stats={};
 for(const [a,b] of [['sim','world'],['world','fleet'],['fleet','weather'],['weather','display'],['display','finish'],['sim','finish'],['now','now']]){
 let data=frames.slice(1).map((f,i)=>f[b]-(a===b?frames[i]:f)[a]).sort((a,b)=>a-b);
 stats[a+'-'+b]=[.5,.95,.99].map(t=>+data[Math.floor(t*data.length)].toFixed(2));
 }
 return {stats,counts:[...counts],fps:(frames.length-1)*1000/(frames.at(-1).now-frames[0].now),panels:[...panels],frames};
 });
 console.log(mode,result.fps,result.stats,result.counts,result.panels.slice(-4));
 await writeFile(directory+'/'+mode+'-'+label+'.json',JSON.stringify(result));
}
}finally{await browser.close()}
