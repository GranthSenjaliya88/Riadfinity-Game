import {lerp,random,smoothstep} from './route.js';

// cloud, sunlight, ambient, sight range (m), wetness, grip, braking,
// steering response, wind, rain, snow, dust, mist, lightning, haze tint
const keys=['cloud','sun','ambient','range','wet','grip','brake','response','wind','rain','snow','dust','mist','storm'];
const presets=[
  ['Sunny',        .13,1,1,451,0,1,1,1,.06,0,0,0,0,0,0xc4e0ed],
  ['Cloudy',       .77,.52,1.03,451*.90,.04,1,.99,.99,.24,0,0,0,.06,0,0xb4c4ce],
  ['Light rain',   .8,.43,.97,451*.85,.53,.85,.93,.94,.33,.34,0,0,.12,0,0xa5b7c6],
  ['Heavy rain',   .94,.26,.8,451*.60,.95,.65,.8,.83,.6,.85,0,0,.27,0,0x849aa9],
  ['Dense fog',    .91,.24,1.09,451*.35,.23,.95,.96,.97,.1,0,0,0,1,0,0xc5d1d5],
  ['Snowfall',     .78,.53,1.12,451*.65,.36,.50,.77,.82,.27,0,.45,0,.2,0,0xd2e2ef],
  ['Snowstorm',    .98,.23,1.05,451*.65,.67,.50,.67,.74,.88,0,1,0,.63,0,0xb9cedf],
  ['Thunderstorm', 1,.15,.69,451*.45,1,.60,.77,.8,.95,1,0,0,.36,1,0x63788f],
  ['Sandstorm',    .88,.33,.9,451*.35,.01,.70,.85,.82,1,0,0,1,.63,0,0xd8a267]
];
export const conditions=presets.map(([name,...values])=>{
  const tint=values.pop();
  const p={name};
  keys.forEach((k,i)=>p[k]=values[i]);
  return {...p,r:(tint>>16)/255,g:((tint>>8)&255)/255,b:(tint&255)/255};
});
const fields=[...keys,'r','g','b'];
export const weights=[
  [29,17,17,9,10,8,3,7,0],   // forest
  [21,17,9,6,12,16,13,6,0],   // mountains
  [49,12,3,0,0,0,0,3,33],     // desert
  [25,19,18,10,17,0,0,11,0],  // coast
  [16,11,0,0,9,35,29,0,0],    // snow valley
  [34,19,16,10,12,0,0,9,0],   // countryside
  [24,17,18,14,14,0,0,13,0]   // outskirts
];
export function chooseWeather(biome,last,rng){
  const row=weights[biome];
  const sum=row.reduce((n,v,i)=>n+(i===last?0:v),0);
  let ticket=rng()*sum;
  for(let i=0;i<row.length;i++){
    if(i!==last && (ticket-=row[i])<0)return i;
  }
  return 0;
}
export function createClimate(seed){
  const schedule=random(seed^0x1163ba41), effects=random(seed^0x31baaced);
  const value={...conditions[0],flash:0,gust:0,clock:0};
  const from={...value};
  let target=0, remaining=30+60*schedule(),transition=8,forced=-1;
  let nextStrike=4,gustTime=0,gustTarget=0;
  function change(i){
    Object.assign(from,value);
    target=i;
    transition=0;
    remaining=30+60*schedule();
    nextStrike=3+effects()*3;
  }
  function override(i){
    forced=i;
    if(i>=0)change(i);
    else remaining=0;
  }
  function update(dt,zone){
    const biome=zone.t<.5?zone.a.id:zone.b.id;
    remaining-=dt;
    if(forced<0&&remaining<=0)change(chooseWeather(biome,target,schedule));
    // Crossing a warm/cold border can be faster than the weather clock.
    // Fade out incompatible precipitation without rerolling the timer.
    if(forced<0&&!weights[biome][target]){
      const wait=remaining;
      change(biome===2?0:1);
      remaining=wait;
    }
    transition+=dt;
    const blend=smoothstep(transition,0,7);
    const p=conditions[target];
    for(const k of fields)value[k]=lerp(from[k],p[k],blend);
    // Ease for 10% at each end, keeping peak grip change below .08 per second.
    const f=Math.min(1,transition/7);
    const gripMix=f<.1?f*f/.18:f>.9?1-(1-f)**2/.18:(f-.05)/.9;
    value.grip=lerp(from.grip,p.grip,gripMix);
    value.name=p.name;
    value.clock+=dt;
    if((gustTime-=dt)<=0){
      gustTime=.65+effects()*1.55;
      gustTarget=effects()*2-1;
    }
    value.gust=lerp(value.gust,gustTarget,1-Math.exp(-dt*2.2));
    value.flash=Math.max(0,value.flash-dt*2.8);
    value.strike=false;
    if(value.storm>.55&&(nextStrike-=dt)<=0){
      value.strike=true;
      value.flash=1;
      nextStrike=6+effects()*9;
    }
    return value;
  }
  return {update,override,value,get remaining(){return remaining},get target(){return target}};
}

// Blend back to dry response when approaching traffic. Gusts affect
// steering effort but never move an unattended car into another lane.
export function handling(w,speed,lane,traffic,input){
  let room=Infinity;
  for(const car of traffic){
    const {ahead,speed:other,lane:otherLane}=car.userData;
    if(ahead>=-5&&Math.abs(lane-otherLane)<4.2){
      room=Math.min(room,(ahead-5)/Math.max(1,(speed-other)/3.6));
    }
  }
  const exposure=smoothstep(room,2,4);
  const gust=w.gust*w.wind*(.035+.075*w.dust)*exposure;
  return {
    throttle:lerp(1,w.grip,exposure),
    braking:lerp(1,w.brake,exposure),
    steer:input*lerp(1,w.response,exposure)*(1+gust*input)
  };
}
