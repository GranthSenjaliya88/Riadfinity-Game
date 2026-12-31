import * as T from 'three';
import {makeTraffic} from '../src/traffic.js';
import {loadFleet} from '../src/fleet.js';
import {loadScenery} from '../src/assets.js';
import {models} from '../src/survival.js';
import {lighting,reflections} from '../src/lighting.js';
import {createWeather} from '../src/weather.js';
import {createOptics} from '../src/optics.js';
import {createWorld} from '../src/world.js';
import {surface,corners} from '../src/dynamics.js';
import {performanceBudget} from '../src/quality.js';

const $=id=>document.querySelector(id);
const opts={tier:1,graphics:'Medium',automatic:false,reducedMotion:true};
const renderer=new T.WebGLRenderer({antialias:false});
$('#game').append(renderer.domElement);
const scene=new T.Scene(),cam=new T.PerspectiveCamera(55,innerWidth/innerHeight,.1,680);
scene.background=new T.Color(0x9cc5c1);
scene.fog=new T.Fog(0x9cc5c1,115,451);
const player=new T.Group(),vehicle={root:player,ready:reflections(renderer).then(environment=>({environment}))};
await loadScenery();
const lights=lighting(scene,renderer);
const world=createWorld(scene,lights,opts.tier);
const budget=performanceBudget(renderer,world,opts);
world.reset(1);
const scenery=scene.children.filter(o=>!o.isLight);
const floor=new T.Mesh(new T.PlaneGeometry(160,160),new T.MeshStandardMaterial({color:0x5f6871}));
floor.receiveShadow=true;
floor.rotation.x=-Math.PI/2;
scene.add(floor);
const palette=[0x21618b,0xba372f,0xd4dae0,0xe8e7df,0xe4e3df,0x337aa5,0x455263,0xffb416,0x812a23,0x2579ba];
const fleet=Array.from({length:50},(_,i)=>{
  const type=i%10,car=makeTraffic(type===9?1:type,palette[type]);
  Object.assign(car.userData,{sport:type===9,meshTier:opts.tier,speed:90,signal:0,active:true});
  scene.add(car);
  return car;
});
const weather=createWeather({scene,camera:cam,renderer,world,player,traffic:fleet,vehicle,options:opts});
const present=createOptics(renderer,scene,cam,world,opts);
const batches=await loadFleet(fleet,renderer,vehicle,opts.tier,scene);
for(const {userData:d} of fleet){
  if(!d.axles)throw Error('Missing rig '+d.name);
  d.contacts=corners(d.axles);
}
const names=[...models.map(m=>m[0]),'Sports car'];
const views=['Three-quarter','Front','Rear','Side','Top','Front quarter','Highway','Dense traffic','Overtake'];
const ranges=[5,10,25,50,75,100,150,200,300];
const skies=['Day','Night','Heavy rain','Night rain','Fog'];
for(const [id,list] of Object.entries({model:names,view:views,level:['Auto',0,1,2,3,4],range:ranges,sky:skies})){
  for(const name of list)$('#'+id).add(new Option(name));
}
const tick=()=>new Promise(requestAnimationFrame);
let lastSky,previousView;
function draw({id=1,view=0,lod=-1,distance=5,sky=0,brake=false,signal=false,time=0,dt=1,loop=false}={}){
  const studio=view<6,dense=view===7;
  const tracking=view===8;
  const s=dense||tracking?time*55.56:0;
  if(lastSky!==sky||previousView!==view){
    lastSky=sky;previousView=view;
    $('#weather-preview').value=[0,0,3,3,4][sky];
    weather.reset(1);
    weather.step(12,0,90,0);
  }
  for(const o of scenery)o.visible=!studio;
  world.update(s,sky===1||sky===3?22:10);
  if(studio)for(const o of scenery)o.visible=false;
  world.place(player,0,0);
  floor.visible=studio;
  const focus=fleet[id],d=focus.userData;
  if(studio){
    const dir=[[.68,.29,1],[0,.13,-1],[0,.13,1],[1,.12,0],[0,1,.0001],[-.68,.28,-1]][view];
    const target=new T.Vector3(0,d.height*.47,0);
    cam.position.set(...dir).normalize().multiplyScalar(d.length*(view===4?1.23:1.05)+.55).add(target);
    cam.lookAt(target);
    scene.background.setHex(0x738393);
  }else{
    scene.background.setHex(0x9cc5c1);
    cam.position.set(tracking?3.6:distance===5&&!dense?1.35:0,dense?2.9:1.55,3);
    cam.lookAt(world.route.x(s+40)-world.route.x(s),world.route.y(s+40)-world.route.y(s)-1.1,-37);
  }
  cam.updateMatrixWorld();
  batches?.begin(cam,renderer.domElement.height);
  for(let i=0;i<fleet.length;i++){
    const car=fleet[i],a=car.userData;
    car.visible=dense||i===id;
    if(!car.visible)continue;
    const opp=dense&&i%2;
    let ahead=dense?9+Math.floor(i/2)*14+opp*12-time*(opp?77:30):tracking?155-time*30:distance;
    if(loop&&dense)ahead=((ahead+10)%350+350)%350-10;
    const x=dense?(Math.floor(i/2)%3-1)*3.6-(opp?23:0):0;
    a.lane=x;
    a.ahead=ahead;
    if(studio){
      car.position.set(0,0,0);car.rotation.set(0,0,0);
    }else{
      world.place(car,ahead,x);
      if(opp)car.rotation.y+=Math.PI;
      car.position.y+=.04+surface(s+ahead,x);
    }
    a.braking=brake;
    a.signal=signal?1:0;
    a.body={pitch:0,roll:0,heave:surface(s+ahead,x)};
    for(const w of a.contacts){
      w.road=a.body.heave;
      w.spin=w.previousSpin=-25*time/w.radius;
      w.angle=studio&&w.front?.25*Math.sin(time*2):0;
    }
    a.forceLod=lod;
    a.updateModel(ahead,1,s+ahead,dt);
  }
  batches?.end();
  renderer.info.reset();
  weather.value.clock=12+time;
  weather.draw(s,90,1/60);
  if(studio){
    lights.sun.position.set(-25,40,28);
    lights.sun.shadow.autoUpdate=true;
  }
  present(weather.value,90);
  const visible=fleet.filter(c=>c.visible&&c.userData.inView);
  const target=dense?visible.reduce((a,c)=>a.distance<c.userData.distance?a:c.userData,d):d;
  return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,textures:renderer.info.memory.textures,
    lod:target.lod,visible:visible.length};
}
renderer.info.autoReset=false;
const gl=renderer.getContext(),dbg=gl.getExtension('WEBGL_debug_renderer_info');
const gpu=dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
async function bench(){
  const runs=[];
  for(let i=-30;i<0;i++){await tick();draw({view:7,time:i/120})}
  for(let k=0;k<3;k++){
    const ms=[],cpu=[],calls=[],tris=[];
    const start=await tick();
    let prev=start;
    for(let i=0;i<90;i++){
      const t=performance.now(),stats=draw({view:7,time:i/360,dt:1/60});
      cpu.push(performance.now()-t);
      calls.push(stats.calls);tris.push(stats.triangles);
      const now=await tick();
      ms.push(now-prev);prev=now;
    }
    const pct=(values,p=.5)=>values.sort((a,b)=>a-b)[Math.floor(p*values.length)];
    runs.push({fps:90000/(prev-start),median:pct(ms),p95:pct(ms,.95),cpu:pct(cpu),calls:pct(calls),triangles:pct(tris)});
  }
  return {gpu,buffer:[renderer.domElement.width,renderer.domElement.height],active:fleet.length,runs};
}
window.lab={draw,bench,fleet,ranges,renderer};
let start=0,last;
function render(){
  const roll=$('#roll').checked;
  const view=$('#view').selectedIndex;
  const t=roll?(performance.now()-start)/1000:0;
  const dt=roll&&last!==undefined?t-last:1;
  last=t;
  const s=draw({id:$('#model').selectedIndex,view,lod:$('#level').selectedIndex-1,
    distance:+$('#range').value,sky:$('#sky').selectedIndex,signal:$('#signal').checked,
    brake:$('#brake').checked,time:view===8?t%5.5:t,dt,loop:true});
  $('output').textContent='LOD '+s.lod+'  ·  '+s.visible+' visible  ·  '+s.triangles.toLocaleString()+' triangles  ·  '+s.calls+' draws';
}
$('nav').onchange=event=>{
  if(event.target===$('#range'))$('#view').selectedIndex=6;
  last=undefined;start=performance.now();render();
};
window.onresize=()=>{budget.resize();cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();render()};
if(location.search.includes('capture')){
  $('nav').hidden=$('output').hidden=true;
}else{
  render();
  renderer.setAnimationLoop(()=>{if($('#roll').checked)render()});
}
