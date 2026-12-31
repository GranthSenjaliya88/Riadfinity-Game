import {preview} from 'vite';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const sizes=[
  [280,653],[320,568],[360,640],[375,667],[390,844],[412,915],[430,932],
  [480,320],[568,320],[640,360],[667,375],[740,360],[844,390],[915,412],
  [540,720],[600,960],[768,1024],[820,1180],[912,1368],[960,600],
  [1024,768],[1180,820],[1280,800],[1366,1024]
];
const out='graphics-review/responsive';
await mkdir(out,{recursive:true});
const server=await preview({preview:{port:5186,host:'127.0.0.1',strictPort:true}});
const base='http://127.0.0.1:5186';
const b=await chromium.launch({channel:'chrome'});
try{
  const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  p.setDefaultTimeout(110000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,140))});
  const shot=name=>p.screenshot({path:out+'/'+name+'.jpg',quality:88,scale:'css'});
  const resize=async(width,height)=>{
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  };
  for(const path of ['/','/modes/','/settings/','/garage/','/records/','/help/']){
    await p.goto(base+path);
    await p.waitForSelector('main');
    await p.evaluate(()=>document.fonts.ready);
    if(path==='/garage/')await p.getByText(/Drag to rotate/).waitFor();
    for(const [w,h] of sizes){
      await resize(w,h);
      const excess=await p.evaluate(()=>document.documentElement.scrollWidth-visualViewport.width);
      if(excess>1||await p.evaluate(()=>innerWidth)>w+1)errors.push([path,w,h,excess]);
      if(w===320||w===768)await shot((path.split('/')[1]||'home')+'-'+w);
    }
  }
  console.log('Site checks',errors);
  await resize(390,844);
  await p.goto(base+'/play.html?mode=infinite&seed=alpine');
  await p.waitForSelector('#start:enabled');
  for(const [w,h] of sizes){
    await resize(w,h);
    const layout=await p.evaluate(()=>{
      const el=document.querySelector('#overlay');
      return [el.scrollWidth-el.clientWidth,document.querySelector('#start').getBoundingClientRect().bottom];
    });
    if(layout[0]>1||layout[1]>h)errors.push(['menu',w,h,layout]);
    if([320,568,768,1024].includes(w))await shot('menu-'+w);
  }
  await resize(390,844);
  await p.tap('#start');
  await p.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent)>55);
  const c=await p.context().newCDPSession(p);
  const point=async(key,id)=>{
    const r=await p.locator('[data-key='+key+']').boundingBox();
    return {id,x:r.x+r.width/2,y:r.y+r.height/2};
  };
  const input=(type,...touchPoints)=>c.send('Input.dispatchTouchEvent',{type,touchPoints});
  const gas=await point('gas',1),left=await point('left',2);
  await input('touchStart',gas);
  await input('touchStart',gas,left);
  await p.waitForFunction(()=>document.querySelectorAll('.touch .pressed').length===2);
  await input('touchEnd',left);
  await input('touchEnd');
  await p.waitForFunction(()=>document.querySelectorAll('.touch .pressed').length===0);
  for(const [w,h] of sizes){
    await resize(w,h);
    await p.waitForTimeout(130);
    const issues=await p.evaluate(()=>{
      const bounds=[],issues=[];
      for(const el of document.querySelectorAll('.touch button,header button,.hud,.day-clock,#conditions,#survival,#reward,#hazard,#flyover')){
        const r=el.getBoundingClientRect();
        if(!r.width||getComputedStyle(el).visibility==='hidden')continue;
        const key=el.dataset.key||el.id||el.className;
        if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)issues.push(key+' outside');
        if(el.matches('button')&&(r.width<44||r.height<44||document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')!==el))issues.push(key+' tap');
        for(const [id,a] of bounds)if(r.left<a.right-1&&r.right>a.left+1&&r.top<a.bottom-1&&r.bottom>a.top+1)issues.push(key+' overlaps '+id);
        bounds.push([key,r]);
      }
      if(!document.querySelector('.touch button').getBoundingClientRect().width)issues.push('controls missing');
      const canvas=document.querySelector('#game canvas');
      if(Math.abs(canvas.clientWidth-innerWidth)>1||Math.abs(canvas.clientHeight-innerHeight)>1)issues.push('canvas');
      return issues;
    });
    if(issues.length)errors.push([w,h,issues]);
    await shot('play-'+w);
  }
  await p.tap('#pause');
  await resize(320,568);
  await shot('paused');
  await p.tap('#restart');
  await p.waitForSelector('#overlay.hidden',{state:'attached'});
  console.log(sizes.length,'sizes');
  assert.deepEqual(errors,[]);
}finally{await b.close();await server.close()}
