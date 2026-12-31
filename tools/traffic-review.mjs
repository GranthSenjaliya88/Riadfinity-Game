import {chromium} from 'playwright-core';
import sharp from 'sharp';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const label=process.argv[2]||'after',out='graphics-review/traffic/'+label;
assert.ok(/^[a-z0-9-]+$/i.test(label)&&label.toLowerCase()!=='before','Choose a fresh capture label');
const base=process.env.ROADFINITY_URL||'http://127.0.0.1:5184';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
try{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  p.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID|WebGL: INVALID|fallback traffic|detail unavailable/i.test(m.text())){
      errors.push(m.text());console.error(m.text());
    }
  });
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  await p.goto(base+'/tests/traffic.html?capture');
  await p.waitForFunction(()=>window.lab!==undefined,null,{timeout:60000});
  const data={frames:{}};
  async function frame(options,name){
    const {image,stats}=await p.evaluate(o=>{
      const stats=lab.draw(o);
      return {image:lab.renderer.domElement.toDataURL(),stats};
    },options);
    const input=Buffer.from(image.split(',')[1],'base64');
    if(name){
      data.frames[name]=stats;
      await writeFile(out+'/'+name+'.png',input);
    }
    return input;
  }
  await frame({view:6});
  assert.deepEqual(errors,[]);
  if(!process.argv.includes('--bench')){
    for(const m of await p.evaluate(()=>lab.ranges))await frame({view:6,distance:m},'sedan-'+m+'m');
    for(const [name,o] of Object.entries({
      sedan:{},front:{view:5},compact:{id:0},suv:{id:2},dense:{view:7},
      rain:{view:6,sky:3,signal:true,brake:true},night:{view:6,sky:1},
      fog:{view:6,distance:25,sky:4},pass:{view:8,time:4.91},sports:{id:9,view:5}
    }))await frame(o,name);
    console.log('Captured highway frames');
    await p.setViewportSize({width:400,height:250});
    await frame({view:1});
    for(const lod of [0,1,2,3,4]){
      const parts=[];
      for(let id=0;id<10;id++)for(let i=0;i<5;i++){
        const input=await frame({id,lod,view:[1,2,3,4,0][i]});
        parts.push({input,left:i*400,top:id*250});
      }
      await sharp({create:{width:2000,height:parts.length*50,channels:3,background:'#000'}})
        .composite(parts).png().toFile(out+'/level-'+lod+'.png');
      console.log('Inspected LOD',lod);
    }
    await p.setViewportSize({width:1280,height:720});
    await frame({view:7});
  }
  if(!process.argv.includes('--shots')){
    data.benchmark=await p.evaluate(()=>lab.bench());
    console.log(data.benchmark);
  }
  data.approach=await p.evaluate(()=>{
    const car=lab.fleet[1],d=car.userData,shape=d.collider,levels=[],fades=[];
    let time=0;
    for(const distance of [300,275,250,225,200,175,150,125,100,75,50,25,10]){
      for(let i=0;i<2;i++){
        time+=.08;
        lab.draw({view:6,distance,brake:true,signal:true,dt:.08,time});
        if(d.collider!==shape||d.lampState.y<5)throw Error('Lost braking or structural footprint');
        if(levels.at(-1)!==d.lod)levels.push(d.lod);
        if(d.transition<1)fades.push({distance,level:d.lod,coverage:d.transition});
        const w=d.contacts[0];
        if(Math.abs(d.wheelPose.x-w.spin%(2*Math.PI))>1e-5)throw Error('Wheel phase mismatch');
        if(d.lod<2){
          const mount=car.getObjectByName('Traffic LOD '+d.lod).children[1];
          const wheel=d.contacts.find(c=>Math.abs(c.radius-mount.position.y)<.001);
          if(!wheel||Math.abs(mount.children[0].rotation.x-wheel.spin)>.01)throw Error('Rig lost spin');
        }
      }
    }
    return {levels,fades};
  });
  assert.deepEqual(data.approach.levels,[4,3,2,1,0]);
  assert.equal(data.approach.fades.length,4);
  await writeFile(out+'/results.json',JSON.stringify(data,null,2));
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
