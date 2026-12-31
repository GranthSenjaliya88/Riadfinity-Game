import {disposeScene} from './dispose.js';
import {createSimulation} from './simulation.js';
import {selectedPhysics} from './vehicle-profiles.js';
import {installControls} from './controls.js';
import {telemetry} from './telemetry.js';
import {trafficInspection} from './traffic-inspection.js';
import {collisionDebug} from './collision-debug.js';
import {impactReview} from './impact-review.js';
import {loadScenery} from './assets.js';
import {graphicsPresets,resolveGraphics,performanceBudget} from './quality.js';
import {createOptics} from './optics.js';
import {installAudio} from './audio.js';
import {read,save,credit,tuning,modes,modeCover} from './progress.js';
import {createTraffic} from './traffic.js';
import {resetHud,updateHud,finishHud,routeHud} from './run-hud.js';
import {timeControls} from './daylight.js';
import { createWeather } from './weather.js';
import { createWorld } from './world.js';
import { seedNumber } from './route.js';
import { createCameraRig } from './camera.js';
import { lighting } from './lighting.js';
import * as THREE from 'three';
import { createPlayerVehicle } from './vehicle.js';

const container = document.querySelector('#game');
const overlay = document.querySelector('#overlay');
const title = document.querySelector('#title');
const message = document.querySelector('#message');
const start = document.querySelector('#start');
const pauseButton = document.querySelector('#pause');
const hudDistance = document.querySelector('#distance');
const hudSpeed = document.querySelector('#speed');
const hudBest = document.querySelector('#best');
const params=new URLSearchParams(location.search);
const mode=Object.hasOwn(modes,params.get('mode'))?params.get('mode'):'infinite';
overlay.style.setProperty('--drive-cover','url("/'+modeCover(mode)+'")');
const saveData=read(),options=saveData.settings;
const graphics=document.querySelector('#graphics-quality');
graphics.disabled=true;
for(const preset of graphicsPresets)graphics.add(new Option(preset,preset));
graphics.value=options.graphics;
const graphicsValue=document.querySelector('#graphics-value');
graphicsValue.textContent=graphics.value;
resolveGraphics(options);
const graphicsStatus=document.querySelector('#graphics-status');
graphics.onchange=()=>{
  const previous=options.tier;
  graphicsValue.textContent=graphics.value;
  options.graphics=graphics.value;
  resolveGraphics(options);
  // Reconfigure the renderer only. The live drive and its clocks stay paused.
  if(previous!==options.tier){
    world.setTier(options.tier);
    survival.setTier?.(options.tier);
    weather.setTier();
    present.dispose?.();
    present=createOptics(renderer,scene,camera,world,options);
    if(!previous||!options.tier){
      scene.traverse(obj=>{
        if(obj.material)for(const mat of [obj.material].flat())mat.needsUpdate=true;
      });
    }
  }
  budget=performanceBudget(renderer,world,options);
  if(previous!==options.tier)prepareTraffic();
  idleDirty=true;
  const profile=read();
  profile.settings.graphics=graphics.value;
  graphicsStatus.textContent=save(profile)?'':'Applied for this session only';
};
const tune=tuning(mode==='daily'?{speed:0,acceleration:0,handling:0,braking:0,durability:0}:read().levels);
const restart=document.querySelector('#restart'),load=document.querySelector('#load');
const full=document.querySelector('#full');
full.onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{full.textContent='Unavailable'}
};
document.querySelector('.eyebrow span').textContent=modes[mode];
document.querySelector('.eyebrow use').setAttribute('href','/menu-icons.svg#'+mode);
const actionText=start.querySelector('b');
message.textContent={infinite:'Dodge traffic, earn coins and beat your best distance.',relax:'No traffic or damage. Set the time and explore.',night:'Navigate the night highway under headlights.',storm:'Survive heavy rain, lightning and reduced grip.',daily:'Today’s seeded route. Stock performance, same starting conditions.'}[mode];
let best=read().best,banked=0,wallet=read().coins,lastSaved=0;
function checkpoint(){
  if(!survival.stats||clock.relaxed||state==='ready')return;
  const p=read();
  const amount=credit(p,survival.stats,banked,distance);
  wallet=p.coins;
  if(save(p))banked=amount;
  else hudBest.title='Local storage unavailable';
  lastSaved=elapsed;
}
document.addEventListener('fullscreenchange',()=>{
  full.setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Fullscreen');
  full.textContent=document.fullscreenElement?'×':'⛶';
});
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc5c1);
scene.fog = new THREE.Fog(0x9cc5c1, 115, 451);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 680);
let renderer;
try{
  renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'});
}catch(error){
  load.textContent='WebGL 2 is unavailable. Enable hardware acceleration or try another browser.';
  throw error;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);
load.querySelector('span').textContent='Loading scenery…';
try{
  await loadScenery();
}catch(error){
  load.textContent='Scenery unavailable. Reload to retry.';
  throw error;
}
load.querySelector('span').textContent=mode==='relax'?'Loading vehicle…':'Loading vehicle and traffic…';
const world=createWorld(scene,lighting(scene,renderer),options.tier);
let budget=performanceBudget(renderer,world,options);
const challenge=mode==='daily'?new Date().toISOString().slice(0,10):new URLSearchParams(location.search).get('seed');
function newSeed(){
  return seedNumber(challenge??String(crypto.getRandomValues(new Uint32Array(1))[0]));
}
let seed=newSeed(), firstRun=true;
world.reset(seed);
const vehicle = createPlayerVehicle(new THREE.Group(),renderer,e=>{
  if(e.total)load.querySelector('progress').value=Math.round(90*e.loaded/e.total);
},saveData.car,selectedPhysics(saveData));
const player = vehicle.root;
player.position.set(0,0,3);
scene.add(player);
start.disabled = true;

world.place(player,0,0);
const survival=createTraffic(scene,world,vehicle,renderer,options.tier,mode!=='relax');
const {traffic}=survival;
// Opt-in, read-only sampling for browser tests without GPU timer queries.
if(params.has('frameStats'))renderer.domElement.activeTraffic=()=>
  traffic.reduce((n,car)=>n+Number(!!car.userData.active),0);
const graphicsPanel=trafficInspection(renderer,traffic,params.has('trafficStats'));
const review=impactReview({
  armed:params.has('replay'),
  available:()=>state==='playing'||state==='over'||state==='paused',
  enter(){controls.clear();if(state==='playing')audio.pause()},
  leave(){last=performance.now();if(state==='playing')audio.play()}
});
const colliderView=collisionDebug(scene,world,vehicle,survival,options,params.has('colliders'),review);
let inspectionCamera;
const viewButton=document.querySelector('#view');
const heightInput=document.querySelector('#height');
const shakeInput=document.querySelector('#shake');
const settings={height:0,shake:false,reducedMotion:options.reducedMotion};
const weather=createWeather({scene,camera,renderer,world,player,traffic,vehicle,options,storm:mode==='storm'});
let present=createOptics(renderer,scene,camera,world,options);
// Prepare the traffic programs with the active render target, lights and
// probe hooks. Changing presets can invalidate all three while paused.
let trafficPreview;
async function prepareTraffic(){
  if(!trafficPreview)return;
  try{
    if(present.prepare)await present.prepare(trafficPreview);
    else await renderer.compileAsync(trafficPreview,camera,scene);
  }catch(error){console.warn('Deferred traffic shader compilation',error)}
}
Promise.all([vehicle.ready,survival.ready]).then(async([,batches])=>{
  if(mode!=='relax'){
    const fleet=new THREE.Group();
    const seen=new Set(),textures=new Set(),submitted=new Set();
    if(batches?.meshes.length){
      const {mesh}=batches.meshes[0];
      fleet.add(new THREE.InstancedMesh(mesh.geometry,mesh.material,1));
    }
    for(const car of traffic)car.traverse(obj=>{
      if(!obj.isMesh||seen.has(obj.material))return;
      seen.add(obj.material);
      for(const tex of Object.values(obj.material)){
        if(tex?.isTexture&&!tex.isRenderTargetTexture&&tex.image)textures.add(tex);
      }
      // Repeated pool entries share geometry and shader variants.
      if(submitted.has(obj.geometry))return;
      submitted.add(obj.geometry);
      const mesh=new THREE.Mesh(obj.geometry,obj.material);
      mesh.receiveShadow=obj.receiveShadow;
      fleet.add(mesh);
    });
    trafficPreview=fleet;
    for(const tex of textures)renderer.initTexture(tex);
    await prepareTraffic();
  }
  if(!vehicle.root.userData.loaded){
    load.textContent='Vehicle unavailable. Reload to retry.';
    return;
  }
  graphics.disabled=false;start.disabled=false;load.hidden=true;idleDirty=true;
}).catch(error=>{
  load.textContent='Could not prepare the drive. Reload to retry.';
  console.error(error);
});
const audio=installAudio(options,vehicle.physics,params.has('audioDebug'));
audio.controls();
const clock=timeControls(mode);
clock.leave.onclick=()=>location.assign('/modes/');
restart.onclick=reset;
const views=createCameraRig(camera,player,traffic,settings);
views.reset(0);
function changeView(){
  if(state==='playing') views.next();
}
viewButton.addEventListener('click',changeView);
const gear=document.querySelector('#gear'),beamIcon=document.querySelector('#beam');
function changeLights(){
  player.userData.headlights=!(player.userData.headlights??(world.environment.beams.intensity>20));
  beamIcon.hidden=!player.userData.headlights;
}
const debug=telemetry(params.has('debug'),player);
heightInput.oninput=()=>{settings.height=Number(heightInput.value)};
shakeInput.onchange=()=>{settings.shake=shakeInput.checked};
let idleDirty=true;
renderer.domElement.addEventListener('webglcontextrestored',()=>{idleDirty=true});
let state='ready', speed=0, distance=0, elapsed=0;
let retired=false;
window.addEventListener('pagehide',event=>{
  checkpoint();
  if(event.persisted)return;
  retired=true;
  gameSize.disconnect();
  window.removeEventListener('resize',resizeDrive);
  graphicsPanel.dispose();
  weather.dispose();
  present.dispose?.();
  disposeScene(scene);
  renderer.dispose();
});
const controls=installControls(()=>state==='playing'&&!review.active,togglePause,changeView,changeLights);
function setBest(){hudBest.innerHTML=`${best.toFixed(2)} <em>km</em>`;}
const simulation=createSimulation(world,vehicle,weather,survival,tune,options,review.history);
function reset(){
  controls.clear();
  if(state==='paused')checkpoint();
  restart.hidden=true;
  banked=0;lastSaved=0;wallet=read().coins;best=read().best;setBest();
  speed=65; distance=0; elapsed=0; player.position.x=0; vehicle.reset();
  simulation.reset(speed);last=performance.now();
  player.userData.headlights=undefined;beamIcon.hidden=true;
  renderer.domElement.style.opacity=1;
  if(!firstRun){
    seed=newSeed();
    world.reset(seed);
  }
  firstRun=false;

  world.place(player,0,0);
  clock.begin();
  survival.reset(seed,clock.relaxed);
  resetHud(clock.relaxed);
  if(survival.stats)survival.stats.health=tune.health;
  views.reset(speed,['Chase','Cockpit','Hood','Low rear','Cinematic','Bumper'].indexOf(options.camera));
  weather.reset(seed);
  audio.play(true);
  viewButton.querySelector("span").textContent=views.name;
  state='playing'; overlay.classList.add('hidden'); pauseButton.textContent='Ⅱ';
}
function crash(){
  checkpoint();
  audio.pause(true);
  clock.end();
  message.textContent=finishHud(survival.stats,distance,distance>best);
  state='over';graphicsStatus.textContent=''; best=Math.max(best,distance); try{localStorage.setItem('roadfinity-best',String(best));}catch{} setBest();
  title.innerHTML='Journey<br><i>complete.</i>'; overlay.dataset.screen='over';actionText.textContent='DRIVE AGAIN'; overlay.classList.remove('hidden');overlay.scrollTop=0;
}
function togglePause(){if(state==='playing'){
  controls.clear();
  audio.pause();
  state='paused';graphicsStatus.textContent='';checkpoint();restart.hidden=false;
  views.finishTransition(Math.abs(speed));
  viewButton.querySelector('span').textContent=views.name;
  renderer.domElement.style.opacity=1;
  title.innerHTML='Take a<br><i>breather.</i>';message.textContent='Your journey is paused.';overlay.dataset.screen='paused';actionText.textContent='RESUME DRIVING';overlay.classList.remove('hidden');overlay.scrollTop=0;pauseButton.textContent='▶';}else if(state==='paused'){last=performance.now();audio.play();state='playing';overlay.classList.add('hidden');pauseButton.textContent='Ⅱ';}}
start.addEventListener('click',()=>state==='paused'?togglePause():reset()); pauseButton.addEventListener('click',togglePause);
function resizeDrive(){
  const {clientWidth:w,clientHeight:h}=container;
  if(!w||!h)return;
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  budget.resize();
  idleDirty=true;
}
window.addEventListener('resize',resizeDrive);
// Browser chrome, split view and fullscreen can change the game surface
// independently of orientation or the layout viewport.
const gameSize=new ResizeObserver(resizeDrive);
gameSize.observe(container);
setBest(); let last=performance.now();
function frame(now){
  if(retired)return;
  const seconds=Math.max(0,(now-last)/1000);
  const dt=Math.min(seconds,.1);last=now;
  if(review.active){
    review.update(dt);
    requestAnimationFrame(frame);
    return;
  }
  const driving=state==='playing';
  if(driving){
    graphicsPanel.begin();
    budget.sample(seconds);
    const keys=controls.read(),begin=performance.now();
    const frameData=simulation.advance(dt,keys);
    if(frameData){
      const {motion,render,alpha,result,elapsed:advanced}=frameData;
      debug(seconds,motion,result?.count??traffic.filter(c=>c.userData.active).length,performance.now()-begin);
      elapsed+=advanced;
      speed=motion.speed;
      distance=Math.max(distance,motion.s/1000);
      vehicle.update(render);
      world.update(render.s,clock.tick(advanced),render.yaw);
      world.place(player,0,render.lane,render);
      routeHud(motion);
      survival.draw(render.s,alpha);
      const pace=3.6*Math.hypot(render.u,render.v);
      audio.update({speed:pace,camera:views.name,horn:keys.horn,motion,w:weather.value,
        tunnel:world.environment.tunnel,zone:world.route.zone(render.s),traffic,result,totalCoins:survival.stats?.coins??0});
      if(result){
        if(survival.stats.coins!==banked||elapsed-lastSaved>=2)checkpoint();
        updateHud(result,survival.stats,dt,tune.health,wallet,motion.onRamp||motion.returning);
        if(survival.stats.health<=0)crash();
      }
      const cover=views.update(dt,pace,render.steer,false,Math.max(result?.impact??0,motion.wall*6),render.body.heave,render);
      renderer.domElement.style.opacity=state==='playing'?1-cover:1;
      inspectionCamera=colliderView(motion,render,alpha,camera);
      survival.detail?.(inspectionCamera??camera,render.s,alpha,dt);
      weather.draw(render.s,pace,dt);
      const label=viewButton.querySelector('span');
      if(label.textContent!==views.name)label.textContent=views.name;
      const km=distance.toFixed(2)+' ',kmh=Math.round(pace)+' ';
      if(hudDistance.firstChild.data!==km)hudDistance.firstChild.data=km;
      if(hudSpeed.firstChild.data!==kmh)hudSpeed.firstChild.data=kmh;
      const selected=motion.reverse?'R':'D'+motion.gear;
      if(gear.textContent!==selected)gear.textContent=selected;
    }
  }
  // A paused canvas retains its composited image until the next draw.
  if(state==='playing'){
    if(inspectionCamera)renderer.render(scene,inspectionCamera);
    else present(weather.value,Math.abs(speed));
    idleDirty=true;
  }
  else if(idleDirty&&!document.hidden){renderer.render(scene,camera);idleDirty=false;}
  if(driving)graphicsPanel.end(seconds);
  review.update(0);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
