import {read,save,credit,tuning,modes} from './progress.js';
import './drive.css';
import {createTraffic,makeTraffic} from './traffic.js';
import {resetHud,updateHud,finishHud} from './run-hud.js';
import {timeControls} from './daylight.js';
import { createWeather } from './weather.js';
import { createWorld } from './world.js';
import { seedNumber } from './route.js';
import { createCameraRig } from './camera.js';
import { lighting } from './lighting.js';
import * as THREE from 'three';
import './style.css';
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
const options=read().settings;
const tune=tuning(mode==='daily'?{speed:0,acceleration:0,handling:0,braking:0,durability:0}:read().levels);
const restart=document.querySelector('#restart'),load=document.querySelector('#load');
const full=document.querySelector('#full');
full.onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{full.textContent='Unavailable'}
};
document.querySelector('.eyebrow').textContent=modes[mode].toUpperCase();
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
const renderer = new THREE.WebGLRenderer({ antialias: options.graphics!=='Low' });
renderer.setPixelRatio(Math.min(devicePixelRatio,{Low:.8,Medium:1.25,High:1.75}[options.graphics]));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);
const world=createWorld(scene,lighting(scene,renderer));
if(options.graphics==='Low')renderer.shadowMap.enabled=false;
const challenge=mode==='daily'?new Date().toISOString().slice(0,10):new URLSearchParams(location.search).get('seed');
function newSeed(){
  return seedNumber(challenge??String(crypto.getRandomValues(new Uint32Array(1))[0]));
}
let seed=newSeed(), firstRun=true;
world.reset(seed);
const vehicle = createPlayerVehicle(makeTraffic(2,0xb9ef9f),renderer,e=>{
  if(e.total)load.querySelector('progress').value=Math.round(90*e.loaded/e.total);
});
const player = vehicle.root;
player.position.set(0,0,3);
scene.add(player);
start.disabled = true;
vehicle.ready.then(()=>{start.disabled=false;load.hidden=true});
world.place(player,0,0);
const survival=createTraffic(scene,world,vehicle);
const {traffic}=survival;
const viewButton=document.querySelector('#view');
const heightInput=document.querySelector('#height');
const shakeInput=document.querySelector('#shake');
const settings={height:0,shake:false};
const weather=createWeather({scene,camera,renderer,world,player,traffic,vehicle,options,storm:mode==='storm'});
const clock=timeControls(mode);
clock.leave.onclick=()=>location.assign('/#modes');
restart.onclick=reset;
const views=createCameraRig(camera,player,traffic,settings);
views.reset(0);
function changeView(){
  if(state==='playing') views.next();
}
viewButton.addEventListener('click',changeView);
window.addEventListener('keydown',event=>{
  if(event.target.tagName!=='SELECT' && event.code==='KeyC' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) changeView();
});
heightInput.oninput=()=>{settings.height=Number(heightInput.value)};
shakeInput.onchange=()=>{settings.shake=shakeInput.checked};
let state='ready', speed=0, distance=0, elapsed=0;
window.addEventListener('pagehide',checkpoint);
const keys = {left:false,right:false,gas:false,brake:false};
function setBest(){hudBest.innerHTML=`${best.toFixed(2)} <em>km</em>`;}
function reset(){
  if(state==='paused')checkpoint();
  restart.hidden=true;
  banked=0;lastSaved=0;wallet=read().coins;best=read().best;setBest();
  speed=65; distance=0; elapsed=0; player.position.x=0; vehicle.reset();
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
  views.reset(speed,['Chase','Cockpit','Hood','Low rear'].indexOf(options.camera));
  weather.reset(seed);
  viewButton.querySelector("span").textContent=views.name;
  Object.keys(keys).forEach(k=>keys[k]=false); state='playing'; overlay.classList.add('hidden'); pauseButton.textContent='Ⅱ';
}
function crash(){
  checkpoint();
  weather.pause();
  clock.end();
  message.textContent=finishHud(survival.stats,distance,distance>best);
  state='over'; best=Math.max(best,distance); try{localStorage.setItem('roadfinity-best',String(best));}catch{} setBest();
  title.innerHTML='Journey<br><i>complete.</i>'; start.innerHTML='DRIVE AGAIN <span>→</span>'; overlay.classList.remove('hidden');
}
function togglePause(){if(state==='playing'){
  weather.pause();
  state='paused';checkpoint();restart.hidden=false;
  views.finishTransition(speed);
  viewButton.querySelector('span').textContent=views.name;
  renderer.domElement.style.opacity=1;
  title.innerHTML='Take a<br><i>breather.</i>';message.textContent='Your journey is paused.';start.innerHTML='RESUME DRIVING <span>→</span>';overlay.classList.remove('hidden');pauseButton.textContent='▶';}else if(state==='paused'){weather.play();state='playing';overlay.classList.add('hidden');pauseButton.textContent='Ⅱ';}}
start.addEventListener('click',()=>state==='paused'?togglePause():reset()); pauseButton.addEventListener('click',togglePause);
const keyMap={ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right',ArrowUp:'gas',w:'gas',ArrowDown:'brake',s:'brake'};
window.addEventListener('keydown',e=>{if(e.target.tagName==='SELECT'&&e.key!=='Escape')return;if(e.target.type==='range' && e.key.startsWith('Arrow')) return;const k=keyMap[e.key]||keyMap[e.key.toLowerCase()];if(k){e.preventDefault();keys[k]=true;}if(e.key==='Escape'&&!e.repeat)togglePause();});
window.addEventListener('keyup',e=>{const k=keyMap[e.key]||keyMap[e.key.toLowerCase()];if(k)keys[k]=false;});
window.addEventListener('blur',()=>{Object.keys(keys).forEach(k=>keys[k]=false);if(state==='playing')togglePause();});
document.querySelectorAll('[data-key]').forEach(button=>{const key=button.dataset.key;button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);keys[key]=true;});for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>keys[key]=false);});
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
setBest(); let last=performance.now();
function frame(now){
  const seconds=Math.max(0,(now-last)/1000);
  const dt=Math.min(seconds,.05);last=now;
  if(state==='playing'){
    elapsed+=dt;
    const input=Number(keys.right)-Number(keys.left);
    const control=weather.step(dt,distance*1000,speed,input);
    const acceleration=keys.gas?tune.gas*control.throttle:keys.brake?-tune.brake*control.braking:options.auto?(speed<75?12:-8):-8;
    speed=THREE.MathUtils.clamp(speed+acceleration*dt,0,tune.top);
    const move=speed/3.6*dt;distance+=move/1000;
    const steer=control.steer;
    vehicle.update(speed,steer,dt,keys.brake && !keys.gas);
    player.position.x=THREE.MathUtils.clamp(player.position.x+steer*(3+speed/80)*dt*tune.turn*options.sensitivity/100,-4.35,4.35);
    const lane=player.position.x;
    world.update(distance*1000,clock.tick(seconds));
    world.place(player,0,lane);
    const result=survival.step(dt,distance*1000,speed,lane,weather.severity);
    if(result){
      speed=result.speed;
      if(survival.stats.coins!==banked||elapsed-lastSaved>=2)checkpoint();
      updateHud(result,survival.stats,dt,tune.health,wallet);
      if(survival.stats.health<=0)crash();
    }
    const cover=views.update(dt,speed,steer);
    renderer.domElement.style.opacity=state==='playing' ? 1-cover : 1;
    weather.draw(distance*1000,speed);
    const label=viewButton.querySelector('span');
    if(label.textContent!==views.name) label.textContent=views.name;
    hudDistance.innerHTML=`${distance.toFixed(2)} <em>km</em>`;hudSpeed.innerHTML=`${Math.round(speed)} <em>km/h</em>`;
  }
  renderer.render(scene,camera);requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
