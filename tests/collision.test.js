import test from 'node:test';
import assert from 'node:assert/strict';
import {playerCollider,fleetCollider} from '../src/footprint.js';
import {createRun,models} from '../src/survival.js';
import {createSimulation} from '../src/simulation.js';
import {profiles} from '../src/vehicle-profiles.js';
import {box,sweep,tangent} from '../src/collider.js';
import {respond} from '../src/contact.js';
import {solveRails,FACE,sections} from '../src/barriers.js';
import {route} from '../src/route.js';
import {openVault} from '../server/vault.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {prepareFleetModel} from '../src/fleet.js';
globalThis.self=globalThis;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader({load(url,done){done(new T.Texture())}});
async function player(id){
 const data=await openVault(id), split=data.length-data.readUInt32LE(4);
 const doc=JSON.parse(data.toString('utf8',split));
 doc.buffers[0].uri='data:application/octet-stream;base64,'+data.subarray(8,split).toString('base64');
 for(const m of doc.materials)m.pbrMetallicRoughness={},delete m.normalTexture,delete m.occlusionTexture,delete m.emissiveTexture,delete m.extensions;
 const model=(await loader.parseAsync(doc,'')).scene;
 model.rotation.y=Math.PI;
 const measure=()=>new T.Box3().setFromObject(model,true);
 model.scale.setScalar(4.5/measure().getSize(new T.Vector3()).z);
 model.updateMatrixWorld(true);
 const b=measure();model.position.copy(b.getCenter(new T.Vector3())).negate();model.position.y=.04-b.min.y;model.updateMatrixWorld(true);
 return model;
}
async function fleet(type,lod=0){
 const {scene}=await loader.parseAsync(Uint8Array.from(readFileSync(new URL('../public/traffic/'+type+'-'+lod+'.glb',import.meta.url))).buffer,'');
 return prepareFleetModel(scene,type,true);
}
globalThis.ProgressEvent=class {};

const players=[],fleetShapes=[];
const bounds=collider=>({collider,halfWidth:collider.width/2,halfLength:collider.length/2});
const show=(name,b)=>console.log(name,...[b.width,b.length,(b.minX+b.maxX)/2,(b.minZ+b.maxZ)/2].map(x=>+x.toFixed(4)));
const at=(x=0,z=0,h=0)=>({x,z,h});
const dt=1/120;
const rect=box(.96,2.25),saloon=box(.9,2.3);
const car={collider:rect,mass:1600,inertia:2600};
const body=(x=0,z=30,yaw=0)=>({mass:1600,inertia:2600,x,z,yaw});
const straight={...route(2),x:()=>0,y:()=>0,curvature:()=>0,yaw:()=>0,pitch:()=>0,zone:()=>({a:{id:1}})};
const tune={gas:30,turn:1,top:240,brake:55};
function traffic(shape=saloon){
  return {width:shape.width,length:shape.length,type:1,collider:shape};
}
function place(d,x,z,speed=70){
  d.lane=d.to=d.from=x;d.ahead=z;d.speed=d.cruise=speed;
  d.wait=d.decision=60;d.signal=0;
}

test.before(async()=>{
  for(const id of ['bugatti','gtr']){
    const shape=playerCollider(await player(id),id);
    show(id,shape);players.push(shape);
    assert.ok(shape.width>1.8&&shape.width<1.95&&Math.abs(shape.length-4.5)<.002);
  }
  for(let i=0;i<models.length;i++)for(const lod of i===1?[0,1,2]:[0,2]){
    const shape=fleetCollider(await fleet(i,lod),i);
    show(models[i][0]+' LOD'+lod,shape);fleetShapes.push(shape);
    assert.ok(shape.width>1.6&&shape.width<2.5&&shape.length>3.5&&shape.length<11);
    assert.ok(shape.minZ<0&&shape.maxZ>0&&shape.vertices.length>=4);
  }
});

test('1–4, 11. Both real player outlines overtake every traffic mesh at 200 km/h',()=>{
  for(const gap of [1,.5,.1,.05]){
    let count=0;
    for(const shape of players)for(const other of fleetShapes){
      const d=traffic(other),run=createRun(2,[d]);
      place(d,0,10);
      const x=other.maxX-shape.minX+gap;
      let minimum=Infinity;
      for(let i=0;i<75;i++){
        const m={travel:dt*200/3.6,debugColliders:true};
        const result=run.step(dt,10+i*m.travel,200,x,x,bounds(shape),0,m);
        minimum=Math.min(minimum,d.gap);
        assert.equal(result.speed,200);
        assert.equal(result.lane,x);
        assert.equal(result.impact+Math.abs(result.kick)+Math.abs(result.spin),0);
        assert.ok(!m.scrape&&!m.collision&&!d.contact);
      }
      assert.ok(minimum>=gap-1e-9&&minimum<gap+.002,minimum+' expected '+gap);
      assert.equal(run.stats.health,100);
      assert.equal(run.stats.passes,1);
      assert.equal(run.stats.near,gap<.55?1:0);
      count++;
    }
    console.log(gap+' m',count,'passes');
  }
});
test('5. Thread two cars with 5 cm on each side',()=>{
  const p=players[0],l=traffic(fleetShapes[0]),r=traffic(fleetShapes[2]);
  const run=createRun(12,[l,r]);
  place(l,p.minX-l.collider.maxX-.05,9);
  place(r,p.maxX-r.collider.minX+.05,9);
  for(let i=0;i<80;i++){
    const out=run.step(dt,i*dt*50,180,0,0,bounds(p),0);
    assert.equal(out.speed,180);assert.equal(out.lane,0);
    assert.equal(out.impact,0);
  }
  assert.equal(run.stats.near,2);
});
test('6. Parallel to the rail with 5 cm and 1 mm gaps, across seams',()=>{
  for(const p of players)for(const gap of [.05,.001])for(const dir of [-1,1]){
    const x=dir*(FACE-gap)-(dir>0?p.maxX:p.minX);
    const velocity=body(0,55);
    for(let i=0;i<180;i++){
      const r=solveRails(bounds(p),{path:straight},58+i*55*dt,55*dt,x,x,0,0,velocity,new Map());
      assert.equal(r.next,x);assert.equal(r.travel,55*dt);assert.equal(r.touching.size,0);
    }
    assert.deepEqual(velocity,body(0,55));
  }
});
test('7–8. A shallow scrape slides without damage, exits and permits a new impact',()=>{
  const x=FACE-.96,road={path:straight};
  let state=new Map(),lane=x-.002,events=[],v=body(.6,35);
  for(let i=0;i<120;i++){
    v.x=.6;
    const r=solveRails(car,road,60+i*35*dt,35*dt,lane,lane+v.x*dt,0,0,v,state);
    state=r.touching;lane=r.next;
    events.push(...r.contactEvents);
    assert.ok(!r.wall&&r.scrape>0&&Math.abs(lane-x)<1e-8);
  }
  console.log('Scrape forward m/s after 1s',v.z);
  assert.equal(events.filter(e=>e.state==='enter').length,1);
  assert.equal(events.filter(e=>e.state==='stay').length,119);
  const away=solveRails(car,road,95,.25,lane,lane-.02,0,0,body(-2),state);
  assert.equal(away.contactEvents[0].state,'exit');assert.equal(away.touching.size,0);
  assert.ok(away.next<lane&&!away.scrape);
  const back=solveRails(car,road,96,.15,away.next,lane+.02,0,0,body(5),away.touching);
  assert.equal(back.contactEvents[0].state,'enter');assert.ok(back.wall);
});
test('9. Hard frontal collision, genuine time of impact even with disjoint endpoints',()=>{
  const d=traffic(),run=createRun(2,[d]);place(d,0,4.7,50);
  const m={};const out=run.step(dt,1,150,0,0,bounds(rect),0,m);
  assert.ok(out.impact>0&&out.speed<150&&d.speed>50);
  console.log('Front',out.speed,d.speed,out.impact);
  const c=sweep(rect,at(0,-20),at(0,20),saloon,at(),at());
  assert.ok(c.touch&&Math.abs(c.time-(20-4.55)/40)<1e-9);
  assert.equal(c.normal.z,-1);
  const v=body(0,42);
  const hit=solveRails(car,{path:straight},765,2,-6.65,-6.65,0,0,v,new Map());
  assert.ok(hit.wall>30&&Math.abs(v.z)<1);
});
test('10. Side contact, one damage event, immediate separation and re-entry',()=>{
  const d=traffic(),run=createRun(3,[d]);place(d,0,0,72);
  const step=(old,x,lateral)=>{
    const m={lateral};
    const out=run.step(dt,5,72,old,x,bounds(rect),0,m);
    return {...out,m};
  };
  const first=step(1.87,1.84,-4);
  assert.ok(first.kick>0&&first.impact>0&&first.m.collision.normal.x>.99);
  const hp=run.stats.health;
  const stay=step(first.lane,d.lane+1.82,-4);
  assert.ok(!stay.impact&&run.stats.health===hp&&stay.m.contactEvents[0].state==='stay');
  const exit=step(stay.lane,2.4,5);
  assert.ok(!d.contact&&!exit.impact&&exit.m.contactEvents[0].state==='exit');
  assert.ok(step(2.4,d.lane+1.82,-6).impact);
});
test('12. Reverse impact and glancing touch below damage threshold',()=>{
  const d=traffic(),r=createRun(7,[d]);place(d,0,-4.57,0);
  const m={};const out=r.step(dt,0,-23,0,0,bounds(rect),0,m);
  assert.ok(out.impact&&out.speed>-23&&m.collision.normal.z>.99);
  const second=traffic(),run=createRun(8,[second]);place(second,0,0,55);
  const scrape={lateral:-.8};
  const light=run.step(dt,0,122,1.862,1.856,bounds(rect),0,scrape);
  assert.ok(light.kick>0&&scrape.scrape>0&&Math.abs(light.speed-122)<1&&!light.impact);
});
test('13. Drifting and rotating footprints reject empty AABB corners and detect swept contact',()=>{
  const h=.65,pose=at(0,0,h);
  assert.ok(!sweep(rect,pose,pose,saloon,at(2.9,-4),at(2.9,-4)).touch);
  const hit=sweep(rect,at(-.2,0,h),at(.4,0,h+.12),saloon,at(3,1),at(3,1));
  assert.ok(hit.touch);
  const v=body(12,23,.8),b=body(0,18),j=respond(v,b,hit,false,'vehicle');
  assert.ok(j.magnitude>0&&j.hard&&b.x>0&&v.yaw!==.8);
  const p=at(3.2,0);
  assert.ok(sweep(rect,at(0,0,0),at(0,0,Math.PI),saloon,p,p).touch);
});
test('14. Curved highway positions use the rendered road tangent and true rail face',()=>{
  const path=route(12),s=900,frame=tangent(path,s),p=players[0];
  const x=FACE-p.maxX/Math.cos(path.yaw(s))-.05;
  const clear=solveRails(bounds(p),{path},s,.2,x,x,0,0,body(),new Map(),true);
  assert.ok(!clear.touching.size&&clear.gap>.035&&clear.gap<.065);
  const r=solveRails(bounds(p),{path},s,.2,x,x+.1,0,0,body(12),new Map());
  assert.ok(r.touching.size&&r.wall>0);
  assert.ok(Math.abs(frame.at(s+4,0).h)>1e-6);
  const d=traffic(),run=createRun(2,[d],path);place(d,0,4.6,45);
  assert.ok(run.step(dt,s,180,0,0,bounds(rect),0).impact);
});
test('A curved seam cannot hook a fender or trigger another hard hit',()=>{
  for(const debugColliders of [false,true]){
    const weather={value:{},step:(dt,s,v,steer)=>({throttle:1,braking:1,grip:1,steer})};
    const sim=createSimulation({route:route(12)},{physics:profiles.bugatti,geometry:bounds(players[0])},
      weather,{step(){}},tune,{auto:false,sensitivity:100,debugColliders});
    sim.reset(120,850,3.6);
    let m,hits=0;
    for(let i=0;i<540;i++){
      m=sim.advance(dt,{steer:i<300?.36:i<355?-.6:0}).motion;
      if(m.wall)hits++;
      for(const e of m.contactEvents)if(e.normal)assert.ok(Math.abs(e.normal.z)<.005);
      if(i===299){
        assert.ok(m.lane>5.45&&m.speed>110);
        console.log('On curved rail',m.lane,m.speed);
      }
    }
    console.log('After steering away',m.lane,m.speed,hits);
    assert.equal(hits,1);
    assert.ok(m.speed>105&&m.lane>1&&m.lane<4);
  }
});
test('15. Median has open pavement, real end caps, and no wall across its width',()=>{
  for(const s of [-374,650,1674]){
    assert.equal(sections(straight,s).length,2);
    for(let i=0;i<230;i++){
      const x=-i/10;
      const r=solveRails(car,{path:straight},s,0,x,x-.1,-Math.PI/2,-Math.PI/2,body(-12,0),new Map());
      assert.equal(r.touching.size,0);
    }
  }
  const between=solveRails(car,{path:straight},767,2,-11,-11,0,0,body(),new Map());
  assert.ok(!between.wall&&between.travel===2);
});
test('16. Crash timing, event count and velocity agree across render rates',()=>{
  let reference;
  for(const hz of [30,60,90,120]){
    const d=traffic(),run=createRun(6,[d],straight);place(d,0,9,70);
    const weather={value:{},step:()=>({throttle:1,braking:1,grip:1,steer:0})};
    const geometry=bounds(players[0]);
    let impacts=0;
    const sim=createSimulation({route:straight},{physics:profiles.bugatti,geometry},weather,{
      step(dt,s,speed,lane,severity,m){
        const result=run.step(dt,s,speed,m.previousLane,lane,geometry,0,m);
        if(result.impact)impacts++;
        return result;
      }
    },tune,{auto:false,sensitivity:100});
    sim.reset(130);
    let m;
    for(let i=0;i<hz;i++)m=sim.advance(1/hz,{steer:0}).motion;
    const result=[m.s,m.lane,m.speed,run.stats.health,impacts];
    console.log(hz+' Hz',result);
    assert.equal(impacts,1);
    reference??=result;
    assert.deepEqual(result,reference);
  }
});
