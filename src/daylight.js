import * as T from 'three';
const {smoothstep}=T.MathUtils;
export const DAY_SECONDS=720;
export function advance(hour,seconds){
  return (hour+seconds*24/DAY_SECONDS)%24;
}
export function daylight(hour){
  const angle=(hour-6)*Math.PI/12;
  const elevation=Math.sin(angle);
  const night=1-smoothstep(elevation,-.24,.12);
  const warmth=smoothstep(elevation,-.22,.05)*(1-smoothstep(elevation,.09,.54));
  const phase=hour<5?'Night':hour<6?'Dawn':hour<7?'Sunrise':hour<12?'Morning':
    hour<16?'Afternoon':hour<18?'Golden hour':hour<19?'Sunset':'Night';
  return {angle,elevation,night,warmth,phase};
}
export function formatTime(hour){
  const minutes=Math.floor(hour*60+1e-7)%1440;
  return [Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
}

export function timeControls(mode){
  const row=document.createElement('div');
  row.className='time-controls';
  row.innerHTML=`<label><input type="checkbox" id="relax"> Relax Mode</label>
    <div hidden id="manual"><label>Time <input type="range" min="0" max="1435" step="5" value="480" id="hour"><output>08:00</output></label>
    <label><input type="checkbox" id="hold"> Hold time</label></div>
    <button hidden id="leave" type="button">End drive</button>`;
  document.querySelector('.mode-tools').prepend(row);
  const readout=document.createElement('div');
  readout.className='day-clock';
  document.querySelector('#game').after(readout);
  const [relax,slider,hold]=row.querySelectorAll('input');
  const output=row.querySelector('output'),manual=row.querySelector('#manual'),leave=row.querySelector('button');
  let hour=8, text='';
  relax.onchange=()=>{manual.hidden=!relax.checked};
  slider.oninput=()=>{
    hour=Number(slider.value)/60;
    output.textContent=formatTime(hour);
  };
  relax.checked=mode==='relax';
  relax.parentElement.hidden=true;
  manual.hidden=!relax.checked;
  function begin(){
    hour=relax.checked?Number(slider.value)/60:mode==='night'?22:8;
    relax.disabled=true;
    leave.hidden=!relax.checked;
    readout.hidden=false;
  }
  function end(){
    relax.disabled=false;
    leave.hidden=true;
    readout.hidden=true;
  }
  function tick(seconds){
    if(mode==='night')hour=22;
    else if(!relax.checked||!hold.checked)hour=advance(hour,seconds);
    const display=formatTime(hour)+'  ·  '+daylight(hour).phase;
    if(display!==text){
      readout.textContent=text=display;
      if(relax.checked){
        slider.value=String(Math.floor(hour*12)*5);
        output.textContent=formatTime(hour);
      }
    }
    return hour;
  }
  return {begin,end,tick,leave,get relaxed(){return relax.checked}};
}

const twilight=new T.Color(0xff9243), sunset=new T.Color(0xffad68);
const dusk=new T.Color(0x605488), midnight=new T.Color(0x050d22), horizon=new T.Color(0x243657);
export function illuminate(hour,sky,fog){
  const d=daylight(hour);
  const {angle,elevation,night,warmth}=d;
  sky.sunDir.value.set(-.54*Math.cos(angle),elevation,-.86+.43*elevation).normalize();
  sky.moonDir.value.set(.52*Math.cos(angle),-elevation,-.94).normalize();
  sky.night.value=night;
  sky.warmth.value=warmth;
  sky.topColor.value.lerp(dusk,warmth*.76).lerp(midnight,night);
  fog.color.lerp(sunset,warmth).lerp(horizon,night);
  return d;
}

export function updateLights(lights,sky,d,tunnel,renderer){
  const {sun,ambient,moon}=lights;
  const {night,warmth,elevation}=d;
  sun.position.copy(sky.sunDir.value).multiplyScalar(70);
  moon.position.copy(sky.moonDir.value).multiplyScalar(70);
  sun.color.set(0xfff1df).lerp(twilight,warmth);
  sun.intensity=3.35*smoothstep(elevation,-.015,.21)*(1-.86*tunnel);
  sun.shadow.autoUpdate=elevation>.02||!sun.shadow.map;
  sun.shadow.intensity=.8*smoothstep(elevation,.02,.28);
  moon.intensity=.58*night*(1-.8*tunnel);
  ambient.color.set(0xc5e3ff).lerp(sunset,warmth*.54).lerp(horizon,night*.67);
  ambient.groundColor.set(0xa59076).lerp(midnight,night*.66);
  ambient.intensity=(1.19-.39*night)*(1-.36*tunnel);
  renderer.toneMappingExposure=1.08+.21*night-.08*warmth;
}

export function createLamps(scene,player,vehicle,traffic){
  const c=document.createElement('canvas');c.width=c.height=64;
  const ctx=c.getContext('2d'),gradient=ctx.createRadialGradient(32,32,0,32,32,32);
  for(const [r,a] of [[0,1],[.09,.62],[.3,.2],[1,0]])gradient.addColorStop(r,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const map=new T.CanvasTexture(c);
  const halo=color=>new T.SpriteMaterial({map,color,depthWrite:false,blending:T.AdditiveBlending,transparent:true,fog:false});
  const amber=halo(0xffdfa3);
  const lamps=Array.from({length:20},()=>{
    const sprite=new T.Sprite(amber);scene.add(sprite);return sprite;
  });
  const pools=Array.from({length:3},()=>{
    const light=new T.PointLight(0xffdfad,0,21,1.6);scene.add(light);return light;
  });
  const cars=traffic.slice(),paint=new Set();
  // A fixed pool keeps the light count (and compiled programs) stable.
  // Fade the previous owner's beam out before handing a slot to a new car.
  const roadLights=cars.length?Array.from({length:2},()=>{
    const light=new T.SpotLight(0xfff1d9,0,24,.39,.77,1.65);
    light.visible=cars[0].userData.meshTier>=2;
    scene.add(light,light.target);
    return {light,car:null};
  }):[];
  let lastTime=0;
  vehicle.ready.then(()=>player.traverse(o=>{
    if(o.material?.envMap)paint.add(o.material);
  }));
  function update(world,w){
    const {night,tunnel,sky}=world.environment;
    const on=Math.min(1,night*1.6+tunnel+.72*w.mist+.38*w.rain);
    const mist=w.mist+w.rain*.36;
    amber.opacity=(.58+.4*mist)*on;
    const intensity=(.79-.64*night)*(1-.38*w.cloud)*(1-.64*tunnel);
    const rotation=sky.sunDir.value.x*1.5;
    const wet=(w.moisture??w.wet)*(1-tunnel);
    const front=.105+3.4*on;
    world.environment.materials.tower.envMapIntensity=.57-.49*night;
    for(const car of cars){
      const d=car.userData;
      if(d.lastSignal!==d.signal){d.lastSignal=d.signal;d.signalStart=w.clock;}
      const turn=d.signal&&(w.clock-d.signalStart)%.73<.37?d.signal:0;
      d.lamp.emissiveIntensity=front;
      d.tail.emissiveIntensity=d.braking?5.6:.095+on*1.45;
      d.lampState?.set(front,d.tail.emissiveIntensity,turn,d.speed<0?2:0);
      if(car.visible){
        d.updateFinish?.(wet,w.cloud,intensity,rotation);
        if(d.shadow)d.shadow.material.opacity=.88-.18*w.cloud-.17*night;
      }
    }
    cars[0]?.userData.batches?.light(intensity,rotation,wet);
    const step=Math.max(0,Math.min(.1,w.clock-lastTime));
    lastTime=w.clock;
    for(const slot of roadLights){
      const {light}=slot;
      let car=slot.car;
      const enabled=light.visible&&on>.02;
      if(!enabled||!car?.visible||car.userData.distance>37){
        light.intensity=Math.max(0,light.intensity-step*210);
        if(light.intensity>0)continue;
        slot.car=car=null;
        if(!enabled)continue;
        let distance=33;
        for(const other of cars){
          if(!other.visible||other.userData.distance>=distance||roadLights.some(s=>s.car===other))continue;
          car=other;distance=other.userData.distance;
        }
        if(!car)continue;
        slot.car=car;
      }
      const {length,distance}=car.userData;
      const power=on*32*(1-smoothstep(distance,23,37));
      light.intensity=T.MathUtils.damp(light.intensity,power,10,step);
      light.position.set(0,.78,-length*.5-.1).applyQuaternion(car.quaternion).add(car.position);
      light.target.position.set(0,-.13,-length*.5-12).applyQuaternion(car.quaternion).add(car.position);
    }
    const playerOn=player.userData.headlights===undefined?on:Number(player.userData.headlights);
    for(const m of paint){
      m.envMapIntensity=(.79-.62*night)*(1-.42*w.cloud)*(1-.54*tunnel);
      m.envMapRotation.y=sky.sunDir.value.x*1.5;
      if(m.name==='headlight'||m.name==='Park light')m.emissiveIntensity=.14+playerOn*3.4;
      if(m.name==='brake park light'&&m.emissiveIntensity<4)m.emissiveIntensity=.12+playerOn*3.6;
    }
    let n=0,p=0;
    for(const chunk of world.chunks){
      if(!chunk.group.visible)continue;
      for(const bulb of chunk.bulbs){
        const s=lamps[n++];
        s.position.copy(bulb).add(chunk.group.position);
        const z=Math.abs(s.position.z);
        s.visible=on>.001&&z<scene.fog.far;
        s.scale.setScalar((2.7+mist*5)*(1-smoothstep(z,scene.fog.far*.42,scene.fog.far)));
        if(z<30&&p<pools.length){
          const light=pools[p++];
          light.position.copy(s.position);
          light.intensity=on*58*(1-smoothstep(z,16,30));
        }
      }
    }
    while(n<lamps.length)lamps[n++].visible=false;
    while(p<pools.length)pools[p++].intensity=0;
    world.environment.materials.glow.color.setScalar(.74+on*1.8);
    world.environment.materials.street.color.setScalar(.18+on*3.6);
  }
  update.setTier=tier=>{
    for(const {light} of roadLights)light.visible=tier>=2;
  };
  return update;
}
