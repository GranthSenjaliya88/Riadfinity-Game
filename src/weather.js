import {localReflections} from './probe.js';
import {createLamps} from './daylight.js';
import * as T from 'three';
import {conditions,createClimate,handling} from './climate.js';
import {createParticles} from './precipitation.js';
import {createWetRoad} from './wet-road.js';

function preferences(){
  const row=document.querySelector('.mode-tools');
  let selector;
  if(import.meta.env.DEV){
    const label=document.createElement('label');
    label.className='graphics-options';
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
  return {selector,notice};
}

export function createWeather({scene,camera,renderer,world,player,traffic,vehicle,options,storm}){
  const fleet=traffic.slice();
  const lamps=createLamps(scene,player,vehicle,traffic);
  const ui=preferences();
  let quality=Math.min(options.tier,2);
  let effects=createParticles(scene,player,traffic,options.tier);
  let probe=localReflections(renderer,scene,player,vehicle,options,traffic);
  const reflection=createWetRoad(renderer,scene,camera,world,player,options,fleet);
  let reflecting=false;
  function prepareReflection(){
    reflecting=true;
    for(const car of fleet)if(car.visible)car.userData.reflectionPass?.(true);
    world.reflectionPass(true);
  }
  const tint=new T.Color();
  const paint=[];
  vehicle.ready.then(rig=>{
    if(rig)scene.environment=rig.environment;
    const seen=new Set();
    player.traverse(obj=>{
      const m=obj.material;
      if(!m||!m.isMeshPhysicalMaterial||seen.has(m))return;
      seen.add(m);
      paint.push({m,coat:m.clearcoat,rough:m.clearcoatRoughness});
    });
  });
  let exposure=1,delta=0,moisture=0,climate,lastName='',until=0;
  const override=()=>Number(ui.selector?.value??-1);
  ui.selector?.addEventListener('change',()=>climate?.override(override()));
  function reset(seed){
    moisture=0;
    climate=createClimate(seed);
    if(storm)climate.override(7);
    else if(override()>=0)climate.override(override());
    lastName='';
  }
  function step(dt,meters,speed,input){
    delta=dt;
    const w=climate.update(dt,world.route.zone(meters));
    moisture+= (w.wet-moisture)*(1-Math.exp(-dt/(w.wet>moisture?1.3:19)));
    w.moisture=moisture;
    return handling(w,speed,player.position.x,traffic,input);
  }
  function draw(meters,speed,frameTime){
    delta=frameTime;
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
    const flash=options.reducedFlashes?0:w.flash*w.flash*open;
    const dawn=sky.warmth.value*T.MathUtils.smoothstep(-sky.sunDir.value.x,0,.38)*(1-night);
    const zone=world.route.zone(meters);
    materials.foliage.userData.wind.value.set(w.clock*1.48,w.wind*(1+.47*w.gust));
    const fog=scene.fog;
    tint.setRGB(w.r,w.g,w.b,T.SRGBColorSpace).multiplyScalar(1-night*.965);
    fog.color.lerp(tint,Math.min(1,w.cloud*.74+w.mist*.3+w.dust*.23)).addScalar(flash*.24);
    // Keep enough visible road to steer around closing traffic even at 150 km/h.
    fog.far=Math.max(70+speed*.31,Math.min(w.range,[291,385,451,451][options.tier])*(1-.22*dawn));
    fog.near=Math.max(12,Math.min(115,fog.far*.29))*(1-night*.35-sky.warmth.value*.15);
    sky.topColor.value.lerp(tint,w.cloud*.87).addScalar(flash*.31);
    sky.coverage.value=w.cloud;
    sky.motion.value=w.clock*.009;
    sky.dust.value=w.dust;
    sky.flash.value=flash;
    world.lights.sun.intensity*=w.sun;
    world.lights.sun.shadow.intensity*=w.sun;
    world.lights.sun.shadow.radius=1.65+2.6*w.cloud;
    world.lights.moon.intensity*=1-.63*w.cloud;
    world.lights.sun.intensity+=flash*1.55;
    world.lights.ambient.intensity*=w.ambient;
    world.lights.ambient.intensity+=flash*.85;
    world.lights.sun.color.lerp(tint,w.cloud*.55);
    beams.intensity+=open*(w.mist*76+w.rain*44+w.dust*38+w.snow*48);
    if(player.userData.headlights!==undefined)
      beams.intensity=player.userData.headlights?118:0;
    materials.tower.userData.night.value=night;
    materials.ramp.roughness=materials.road.roughness*(1-.64*moisture);
    materials.ramp.color.setScalar(1-.26*moisture);
    materials.terrain.userData.snow.value=w.snow*.91;
    materials.foliage.userData.snow.value=w.snow*.76;
    for(const {m,coat,rough} of paint){
      m.clearcoat=T.MathUtils.lerp(coat,1,w.wet);
      m.clearcoatRoughness=rough*(1-.52*w.wet);
    }
    const targetEV=renderer.toneMappingExposure*(.91+.09*w.cloud+.12*tunnel+.04*night-.1*w.snow);
    exposure=T.MathUtils.damp(exposure,targetEV,1.9,delta);
    renderer.toneMappingExposure=exposure;
    scene.environmentIntensity=(.43-.33*night)*(1-w.cloud*.44)*(1-.75*tunnel);
    scene.environmentRotation.y=sky.sunDir.value.x*1.5;
    lamps(world,w);
    effects.update({...w,flash:options.reducedFlashes?0:w.flash,wet:moisture,mist:Math.max(w.mist,.25*dawn),dust:Math.max(w.dust,.1*zone.weight(2))},meters,speed,open,night,quality);
    // Let each pass check its cadence before touching the scene graph.
    try{
      if(!reflection.render({...w,wet:moisture},quality,open,meters,prepareReflection))probe(prepareReflection);
    }finally{
      if(reflecting){
        reflecting=false;
        world.reflectionPass(false);
        for(const car of fleet)if(car.visible)car.userData.reflectionPass?.(false);
      }
    }
  }
  function setTier(){
    const next=Math.min(options.tier,2);
    lamps.setTier(options.tier);
    if(next!==quality){
      effects.dispose();
      effects=createParticles(scene,player,fleet,options.tier);
      quality=next;
    }
    reflection.resetQuality();
    probe.dispose?.();
    probe=localReflections(renderer,scene,player,vehicle,options,fleet);
  }
  return {reset,step,draw,setTier,dispose(){effects.dispose();reflection.dispose();probe.dispose?.()},get value(){return climate.value},get severity(){
    const w=climate.value;
    return Math.max(w.rain,w.snow,w.dust,w.mist);
  }};
}
