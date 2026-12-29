import {createLamps} from './daylight.js';
import {read,save} from './progress.js';
import * as T from 'three';
import {conditions,createClimate,handling} from './climate.js';
import {createAmbience} from './ambience.js';
import {createParticles} from './precipitation.js';
import {createWetRoad} from './wet-road.js';
import './weather.css';

function preferences(){
  const row=document.createElement('div');
  row.className='weather-options';
  row.innerHTML=`<label>Weather quality <select id="weather-quality"><option>Low</option><option selected>Medium</option><option>High</option></select></label>
    <label><input id="weather-sound" type="checkbox" checked> Weather audio</label>`;
  document.querySelector('.camera-options').after(row);
  const quality=row.querySelector('select'),sound=row.querySelector('input');
  try{
    const saved=localStorage.getItem('roadfinity-weather-quality');
    if(['Low','Medium','High'].includes(saved))quality.value=saved;
    sound.checked=localStorage.getItem('roadfinity-weather-audio')!=='off';
  }catch{}
  row.addEventListener('change',()=>{
    try{
      localStorage.setItem('roadfinity-weather-quality',quality.value);
      localStorage.setItem('roadfinity-weather-audio',sound.checked?'on':'off');
    }catch{}
  });
  let selector;
  if(import.meta.env.DEV){
    const label=document.createElement('label');
    label.textContent='Dev weather ';
    selector=document.createElement('select');
    selector.id='weather-preview';
    selector.add(new Option('Automatic','-1'));
    conditions.forEach((c,i)=>selector.add(new Option(c.name,String(i))));
    label.append(selector);row.append(label);
  }
  const notice=document.createElement('div');
  notice.id='conditions';
  notice.setAttribute('role','status');
  document.querySelector('#game').after(notice);
  return {quality,sound,selector,notice};
}

export function createWeather({scene,camera,renderer,world,player,traffic,vehicle,options,storm}){
  const lamps=createLamps(scene,player,vehicle,traffic);
  const ui=preferences(), audio=createAmbience(options.volume/100);
  ui.quality.value=options.effects;
  ui.quality.onchange=()=>{const p=read();p.settings.effects=ui.quality.value;save(p)};
  const effects=createParticles(scene,player,traffic);
  const reflection=createWetRoad(renderer,scene,camera,world,player);
  const tint=new T.Color();
  const paint=[];
  vehicle.ready.then(()=>{
    const seen=new Set();
    player.traverse(obj=>{
      const m=obj.material;
      if(!m||!m.isMeshPhysicalMaterial||seen.has(m))return;
      seen.add(m);
      paint.push({m,coat:m.clearcoat,rough:m.clearcoatRoughness});
    });
  });
  let climate,playing=false,lastName='',until=0;
  const override=()=>Number(ui.selector?.value??-1);
  ui.selector?.addEventListener('change',()=>climate?.override(override()));
  ui.sound.addEventListener('change',()=>audio.mute(!ui.sound.checked,playing));
  audio.mute(!ui.sound.checked,false);
  function play(){
    playing=true;
    audio.resume();
  }
  function pause(){
    playing=false;
    audio.pause();
  }
  function reset(seed){
    climate=createClimate(seed);
    if(storm)climate.override(7);
    else if(override()>=0)climate.override(override());
    lastName='';
    play();
  }
  function step(dt,meters,speed,input){
    const w=climate.update(dt,world.route.zone(meters));
    return handling(w,speed,player.position.x,traffic,input);
  }
  function draw(meters,speed){
    const w=climate.value;
    const {sky,night,tunnel,materials,beams}=world.environment;
    const open=1-tunnel;
    const label=w.name==='Sunny'&&night>.6?'Clear':w.name;
    if(lastName!==label){
      lastName=label;
      const advisory=w.name.startsWith('Snow')?'Slippery surface':
        w.name==='Sandstorm'?'Crosswinds':w.name==='Dense fog'?'Low visibility':
        /rain|Thunder/.test(w.name)?'Wet road':'';
      ui.notice.textContent=advisory?label+'  ·  '+advisory:label;
      ui.notice.classList.add('announce');
      until=w.clock+4;
    }
    if(w.clock>until)ui.notice.classList.remove('announce');
    const flash=w.flash*w.flash*open;
    const fog=scene.fog;
    tint.setRGB(w.r,w.g,w.b,T.SRGBColorSpace).multiplyScalar(1-night*.965);
    fog.color.lerp(tint,Math.min(1,w.cloud*.74+w.mist*.3+w.dust*.23)).addScalar(flash*.24);
    // Keep enough visible road to steer around closing traffic even at 150 km/h.
    fog.far=Math.max(70+speed*.31,w.range);
    fog.near=Math.max(12,Math.min(115,fog.far*.29))*(1-night*.35-sky.warmth.value*.15);
    sky.topColor.value.lerp(tint,w.cloud*.87).addScalar(flash*.31);
    sky.coverage.value=w.cloud;
    sky.motion.value=w.clock*.009;
    sky.dust.value=w.dust;
    sky.flash.value=flash;
    world.lights.sun.intensity*=w.sun;
    world.lights.sun.shadow.intensity*=w.sun;
    world.lights.moon.intensity*=1-.63*w.cloud;
    world.lights.sun.intensity+=flash*1.55;
    world.lights.ambient.intensity*=w.ambient;
    world.lights.ambient.intensity+=flash*.85;
    world.lights.sun.color.lerp(tint,w.cloud*.55);
    beams.intensity+=open*(w.mist*76+w.rain*44+w.dust*38+w.snow*48);
    materials.terrain.userData.snow.value=w.snow*.91;
    materials.foliage.userData.snow.value=w.snow*.76;
    for(const {m,coat,rough} of paint){
      m.clearcoat=T.MathUtils.lerp(coat,1,w.wet);
      m.clearcoatRoughness=rough*(1-.52*w.wet);
    }
    audio.update(w,speed,open);
    lamps(world,w);
    effects.update(w,meters,speed,open,night,ui.quality.selectedIndex);
    reflection.render(w,ui.quality.selectedIndex,open);
  }
  return {reset,step,draw,pause,play,get severity(){
    const w=climate.value;
    return Math.max(w.rain,w.snow,w.dust,w.mist);
  }};
}
