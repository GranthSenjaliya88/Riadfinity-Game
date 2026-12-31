// Browser-only test entry. Set starting gaps and velocities once before
// releasing the cars. All subsequent motion goes through the live simulators.
import * as T from 'three';
import {createPlayerVehicle} from '../src/vehicle.js';
import {loadScenery} from '../src/assets.js';
import {createTraffic} from '../src/traffic.js';
import {createWorld} from '../src/world.js';
import {lighting} from '../src/lighting.js';
import {createSimulation} from '../src/simulation.js';
import {collisionDebug} from '../src/collision-debug.js';
import {performanceBudget} from '../src/quality.js';
import {sweep} from '../src/collider.js';
import {footprint} from '../src/footprint.js';
import {pilot} from '../tests/test-driver.js';
import {seedNumber} from '../src/route.js';
import {junction} from '../src/interchange.js';

const scene=new T.Scene(),renderer=new T.WebGLRenderer();
scene.fog=new T.Fog(0x9cc5c1,115,451);
const options={auto:false,tier:0,sensitivity:100,automatic:false};
const camera=new T.PerspectiveCamera(55,innerWidth/innerHeight,.1,680);
document.querySelector('#app').replaceChildren(renderer.domElement);
const label=document.createElement('div');
label.style.cssText='position:absolute;top:22px;left:26px;color:white;background:#081729ec;padding:13px 18px;font:600 17px system-ui;border-radius:6px';
document.querySelector('#app').append(label);
await loadScenery();
const world=createWorld(scene,lighting(scene,renderer),0);
world.reset(101);
performanceBudget(renderer,world,options);
const vehicles=['bugatti','gtr'].map(id=>createPlayerVehicle(new T.Group(),renderer,undefined,id));
const run=createTraffic(scene,world,vehicles[0],renderer,0,true);
await Promise.all([...vehicles.map(v=>v.ready),run.ready]);
const car=vehicles[0];
scene.add(car.root);
const draw=collisionDebug(scene,world,car,run,options,true);
const weather={value:{},severity:0,step:(dt,s,v,steer)=>({steer,throttle:1,braking:1,grip:1})};
const tune={gas:30,brake:55,turn:1,top:240};
const tick=1/120;
const stats={};
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const pose=o=>({x:o.position.x,z:3-o.position.z,h:-o.rotation.y});
function render(f,player,traffic,title){
  const {motion:m,render:r,alpha}=f;
  player.update(r);
  world.update(r.s,10,r.yaw);world.place(player.root,0,r.lane,r);
  traffic.draw(r.s,alpha);
  const top=draw(m,r,alpha,camera);
  traffic.detail?.(top??camera,r.s,alpha,1/60);
  renderer.render(scene,top??camera);
  label.textContent=title+'   ·   '+m.speed.toFixed(1)+' km/h   ·   '+(f.result?.count??0)+' active';
}
function visualGap(f,target){
  const a=pose(car.root),b=pose(target);a.h-=f.render.yaw;
  const other=target.userData.collider;
  return sweep(car.bounds.collider,a,a,other,b,b,25).gap;
}
const silent={step(){},draw(){}};
function simFor(player,traffic){
  return createSimulation(world,player,weather,traffic,tune,options);
}
async function drive(kind,speed){
  world.reset(101);
  run.reset(101,false);
  const targets=run.traffic.slice(0,kind==='gap'?2:1);
  // Initial conditions on a seeded straight, with all the other drivers active.
  for(const [i,target] of targets.entries()){
    const d=target.userData;
    const lane=kind==='impact'?0:(i?1:-1)*(car.bounds.halfWidth+d.collider.width/2+.23);
    Object.assign(d,{ahead:kind==='impact'?9.39:8,lane,from:lane,to:lane,speed:60,cruise:60});
  }
  const sim=simFor(car,run);
  sim.reset(speed,6955);
  const data={kind,speed,min:100,visual:100,peak:0,lowest:100,hits:0,roll:0,spring:0};
  let m,shot=false;
  for(let i=0;i<180;i++){
    const keys={steer:pilot(world.route,m),gas:!m||m.speed<speed?1:0};
    const f=sim.advance(tick*2,keys);
    m=f.motion;
    if(i%2===0)await frame();
    render(f,car,run,kind==='impact'?'First contact':kind==='gap'?'Two-sided pass':'Overtake');
    const active=f.result.count;
    data.peak=Math.max(data.peak,active);
    data.lowest=Math.min(data.lowest,active);
    data.hits+=m.contactEvents.filter(e=>e.state==='enter').length;
    data.roll=Math.max(data.roll,Math.abs(f.render.body.roll)*180/Math.PI);
    data.spring=Math.max(data.spring,...m.wheels.map(w=>1000*Math.abs(w.compression)));
    data.min=Math.min(data.min,...targets.map(c=>c.userData.gap));
    data.visual=Math.min(data.visual,...targets.map(c=>visualGap(f,c)));
    if(kind==='impact'&&data.hits){
      data.shownGap=visualGap(f,targets[0]);
      data.toi=m.contactEvents[0].time;data.step=i;
      await window.capture('contact');
      break;
    }
    if(!shot&&kind!=='impact'&&targets[0].userData.ahead<=0){
      data.passing=m.speed;
      data.targets=targets.map(t=>t.userData.speed);
      await window.capture(kind+speed);
      shot=true;
    }
    if(targets.every(c=>c.userData.ahead< -7))break;
  }
  data.passes=run.stats.passes;
  data.health=run.stats.health;
  console.log('RESULT '+JSON.stringify(data));
  return data;
}
// Compare distances to actual visible tire and structural body vertices
// after wheel steering, body roll and suspension have been applied.
function visualBounds(player){
  const chassis=player.root.getObjectByName('Chassis'),v=new T.Vector3();
  const inv=chassis.matrixWorld.clone().invert();
  const ext=[Infinity,-Infinity,Infinity,-Infinity];
  chassis.traverseVisible(o=>{
    if(!o.isMesh||/light|shadow|glass|badge|mirror|cockpit|signal|flare/i.test(o.name+' '+o.material.name))return;
    const mat=inv.clone().multiply(o.matrixWorld);
    const a=o.geometry.attributes.position;
    for(let i=0;i<a.count;i++){
      v.fromBufferAttribute(a,i).applyMatrix4(mat);
      if(v.y>(player===car?.77:.93))continue;
      ext[0]=Math.min(ext[0],v.x);ext[1]=Math.max(ext[1],v.x);
      ext[2]=Math.min(ext[2],-v.z);ext[3]=Math.max(ext[3],-v.z);
    }
  });
  const b=player.bounds.collider;
  return ext.map((x,i)=>1000*(x-[b.minX,b.maxX,b.minZ,b.maxZ][i]));
}
async function roads(kind){
  world.reset(kind==='ramp'||kind==='under'?seedNumber('alpine'):101);
  const path=world.route;
  const fence=kind==='fence',median=kind==='median',opposite=kind==='opposing';
  const traffic=opposite?run:silent;
  run.reset(path.seed,!opposite);
  options.auto=kind==='ramp'||kind==='under';
  const sim=simFor(car,traffic);
  sim.reset(fence?100:median?15:opposite?95:65,median?650:fence||opposite?6955:0,
    fence?5.48:opposite?-23:0);
  let m,entry=-1,release=-1,left=-1,peak=0,shot=false;
  const row={kind,hits:0,wall:0,peakRoll:0,spring:0,peakAngle:0};
  for(let i=0;i<4000;i++){
    if(fence&&entry>=0&&i-entry===44)release=i;
    const steer=fence?(release<0?.12:-.55):median?-.49:opposite?0:pilot(path,m,kind==='ramp');
    const f=sim.advance(tick,{steer,gas:median&&(m?.speed??15)<15?.13:0});
    m=f.motion;
    const contact=m.contactEvents.find(e=>e.point);
    if(contact&&entry===-1){
      entry=i;row.entrySpeed=m.speed;row.closing=contact.closing;
      row.time=contact.at;
    }
    if(m.wall)row.wall++;
    row.hits+=m.contactEvents.filter(e=>e.state==='enter').length;
    if(release>=0&&left===-1&&m.gap>0&&!contact){
      left=i;row.releaseMs=(left-release)*tick*1000;
    }
    row.peakRoll=Math.max(row.peakRoll,Math.abs(m.body.roll)*180/Math.PI);
    row.peakAngle=Math.max(row.peakAngle,Math.abs(m.angle)*180/Math.PI);
    row.spring=Math.max(row.spring,...m.wheels.map(w=>1000*Math.abs(w.compression)));
    peak=Math.max(peak,m.lift);
    const snap=fence?i===entry&&entry>=0:median?m.lane< -11:opposite?i===13:m.s>223;
    const away=fence&&left>=0&&i===left+60;
    if(i%8===0||snap&&!shot||away||contact&&i===entry){
      await frame();render(f,car,traffic,kind);
      if(snap&&!shot){
        row.vertexOffsetsMM=visualBounds(car);
        await window.capture(kind);shot=true;
      }
      if(away){await window.capture('steer-away');row.awayGap=m.gap;break}
      if(opposite&&entry===i){
        row.active=f.result.count;
        row.oncoming=run.traffic.some(o=>o.userData.oncoming&&o.userData.driver?.contact);
        await window.capture('opposing-hit');break;
      }
    }
    if(fence&&release===i)row.releaseSpeed=m.speed;
    if(median&&m.yaw>=Math.PI||!median&&!opposite&&!fence&&m.s>440)break;
    if((opposite||fence)&&i>500)throw Error('missing contact '+kind);
  }
  Object.assign(row,{s:m.s,speed:m.speed,peak,lane:m.lane,yaw:m.yaw});
  console.log('RESULT '+JSON.stringify(row));
  return row;
}

async function gallery(){
  world.reset(101);run.reset(101,false);
  const groups=Array.from({length:9},(_,type)=>run.traffic.find(o=>o.userData.type===type));
  groups.push(run.traffic.find(o=>o.userData.sport));
  const shapes=groups.map(g=>g.userData.collider);
  const bus=groups[5].userData;
  const parkedWidth=bus.collider.maxX;
  const rows=[];
  for(const tier of [0,2,0]){
    options.tier=tier;
    // All tiers now share the five levels. Hold the bus alongside while
    // changing resolution and assert that no structural fit was replaced.
    if(tier===2)Object.assign(bus,{ahead:0,active:true});
    world.setTier(tier);await run.setTier(tier);
    performanceBudget(renderer,world,options);
    if(tier===2){
      stats.busShift=bus.collider.maxX-parkedWidth;
      console.log('RESULT bus change while alongside (mm) '+1000*stats.busShift);
      if(groups.some(g=>g.userData.lodTriangles.length!==5))throw Error('Missing detail levels');
    }
    world.update(6955,10);
    for(const obj of run.traffic)obj.visible=false;
    for(const o of scene.children)if(o.isLineSegments)o.visible=false;
    document.querySelector('#collision-debug').hidden=true;
    for(const [i,g] of groups.entries()){
      const d=g.userData;
      g.visible=true;
      world.place(g,0,0);
      g.position.set(4.2*(i%4-1.5),.05,3+10*(Math.floor(i/4)-1));
    }
    const top=new T.OrthographicCamera(-30,30,17,-17,.1,90);
    top.position.set(0,32,5);top.rotation.x=-Math.PI/2;
    // Use a closer projection to select the highest level for measurement.
    const inspection=new T.OrthographicCamera(-20,20,11,-11,.1,90);
    inspection.position.set(0,32,3);inspection.rotation.copy(top.rotation);
    run.detail(inspection,6955,1,1);
    for(const [i,g] of groups.entries()){
      const d=g.userData;
      if(d.collider!==shapes[i])throw Error('Replaced footprint '+d.name);
      const visible=g.children.filter(o=>o.isGroup&&o.visible);
      if(visible.length!==1||d.lod!==0)throw Error('Wrong detail '+d.name);
      const group=visible[0];
      group.updateWorldMatrix(true,true);
      const fit=footprint(d.type);
      const inv=group.matrixWorld.clone().invert();
      group.traverseVisible(o=>{
        if(!o.isMesh||o.material.transparent||o.geometry.type!=='BufferGeometry')return;
        fit.add(o.geometry,inv.clone().multiply(o.matrixWorld));
      });
      const geometry=fit.build();
      const delta=Math.max(...['minX','maxX','minZ','maxZ'].map(k=>Math.abs(geometry[k]-d.collider[k])));
      rows.push({type:d.name,tier,width:d.collider.width,length:d.collider.length,delta});
    }
    for(const [i,v] of vehicles.entries()){
      v.reset();scene.add(v.root);v.root.rotation.set(0,0,0);
      v.root.position.set(i?2:-2,.05,18);
    }
    label.textContent=(tier?'High':'Low')+'  ·  10 traffic vehicles + 2 player models';
    renderer.render(scene,top);
    for(const v of vehicles)rows.push({tier,type:v.root.userData.car,player:true,offsetMM:visualBounds(v)});
    await window.capture('detail-'+(tier?'high':rows.length===12?'low':'low-again'));
  }
  console.log('RESULT max traffic dimension error (mm) '+1000*Math.max(...rows.filter(r=>!r.player).map(r=>r.delta)));
  return {models:rows,...stats};
}
// Challenge both sides of the split before the bridge rises, plus the
// inside edge of the descending ramp just before it rejoins the highway.
async function flyover(kind){
  const merge=kind==='merge',main=kind==='main';
  world.reset(seedNumber('try19'));run.reset(world.route.seed,true);
  options.auto=true;
  const sim=simFor(car,silent);
  sim.reset(75,merge?316:90,merge?junction(world.route,316).offset:main?4.4:7);
  let s=merge?316:90,worst=0,first,shot=false;
  for(let i=0;i<1000&&s<(merge?344:148);i++){
    const steer=merge?(s>=323?1:0):main?(s>=100?1:0):(s>=104?-.7:0);
    const f=sim.advance(tick,{steer}),m=f.motion;
    s=m.s;
    if(m.contactEvents.some(e=>e.state==='enter'))first??=s;
    const r=junction(world.route,s);
    if(r?.split){
      const error=main?Math.abs(m.lane):Math.abs(m.lane-r.offset);
      worst=Math.max(worst,error);
    }
    if(!shot&&s>=(merge?338:121)){
      await frame();
      render(f,car,silent,main?'Highway side':merge?'Merge side':'Flyover side');
      await window.capture(kind);
      shot=true;
    }
  }
  return {kind,worst,first,s,shot};
}
window.track={drive,roads,gallery,stats,flyover};
