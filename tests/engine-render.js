import {createMixer,createDrive} from '../src/ambience.js';
import {defaults} from '../src/progress.js';
import {profiles} from '../src/vehicle-profiles.js';
import {createDriving} from '../src/driving.js';
import {conditions} from '../src/climate.js';
import {route} from '../src/route.js';
import {audioProfiles} from '../src/vehicle-audio-profiles.js';
import {loadRecordings} from '../src/recorded-engine.js';

const rate=48000;
const dry={...conditions[0],gust:0};
const zone=route(3).zone(80);
function check(value,message){
  if(!value)throw Error(message);
}
function rms(buffer,start,end,ch=0){
  const samples=buffer.getChannelData(ch).subarray(Math.round(rate*start),Math.round(rate*end));
  let power=0;
  for(const x of samples)power+=x*x;
  return Math.sqrt(power/samples.length);
}
function magnitude(buffer,start,hz){
  const data=buffer.getChannelData(0);
  let a=0,b=0;
  for(let i=0;i<rate*.5;i++){
    const phase=i*2*Math.PI*hz/rate;
    const x=data[Math.round(start*rate)+i];
    a+=x*Math.sin(phase);b+=x*Math.cos(phase);
  }
  return Math.hypot(a,b)*4/rate;
}
async function render(car,seconds,settings,tick){
  const ctx=new OfflineAudioContext(2,rate*seconds,rate);
  const owners=new Map();
  for(const p of [audioProfiles.bugatti,audioProfiles.gtr]){
    const bank=await loadRecordings(ctx,p);
    for(const clip of [...bank.on,...bank.off,...bank.shifts,bank.startup]){
      if(clip)owners.set(clip.buffer,p.name);
    }
  }
  const sources=new Set(),makeSource=ctx.createBufferSource.bind(ctx);
  ctx.createBufferSource=()=>{
    const source=makeSource(),start=source.start.bind(source),stop=source.stop.bind(source);
    source.start=(...args)=>{
      if(owners.has(source.buffer))sources.add(source);
      start(...args);
    };
    source.stop=(...args)=>{sources.delete(source);stop(...args);};
    return source;
  };
  const mix=createMixer(ctx,{...defaults,...settings});
  const drive=createDrive(ctx,mix);
  mix.gate.gain.value=1;
  drive.start(car);
  const tasks=[];
  for(let i=1;i<seconds*60;i++){
    tasks.push(ctx.suspend(i/60).then(()=>{
      try{
        const frame=tick(i/60,drive,mix);
        if(frame)drive.update({camera:'Chase',w:dry,zone,tunnel:0,traffic:[],totalCoins:0,...frame});
        if(frame&&car!==profiles.sedan){
          const loops=[...sources].filter(s=>s.loop);
          check(loops.length>=1&&loops.length<=4,'Unexpected recorded loop count '+loops.length);
          check(loops.every(s=>owners.get(s.buffer)===frame.motion.profile.name),'Previous engine still running');
        }
      }finally{ctx.resume();}
    }));
  }
  const [buffer]=await Promise.all([ctx.startRendering(),...tasks]);
  let peak=0;
  for(let c=0;c<2;c++)for(const x of buffer.getChannelData(c))peak=Math.max(peak,Math.abs(x));
  check(peak<.88&&peak>.01,'Peak '+peak);
  return buffer;
}

// A repeatable listening sample. Same real pedal inputs on level asphalt,
// from rest so the full starter, flare and stationary idle are audible.
export async function sprint(id){
  const car=profiles[id],driver=createDriving(car);
  let motion={speed:0,lane:0},s=0;
  return render(car,15,{},(t,drive,mix)=>{
    const gas=t<2?0:t<3.25?.24:t<10?1:0;
    motion=driver.step(1/60,motion.speed,motion.lane,{gas,brake:t>=11?1:0},
      {throttle:1,braking:1,steer:0,grip:1},{gas:30,brake:55,turn:1,top:240},{auto:false,sensitivity:100},0,s);
    s+=motion.travel;
    if(t===14.5)mix.gate.gain.setTargetAtTime(0,t,.062);
    return {motion:{...motion,s}};
  });
}

export async function vehicleChecks(){
  // Both drivetrains at 4000 RPM. Exercise a hot swap, not two fresh contexts.
  const engine=await render(profiles.bugatti,10,{gameplay:0,weather:0},(t,drive)=>{
    if(t===9)drive.shutdown();
    if(t>=9)return;
    const profile=t<4?profiles.bugatti:profiles.gtr;
    const throttle=t<2||t>=4&&t<6?1:0;
    return {camera:t>=7&&t<8?'Cockpit':'Chase',
      motion:{profile,rpm:4000,gear:3,throttle,boost:throttle,lane:0,speed:116}};
  });
  function strongest(start){
    let peak=0,hz=0;
    for(let f=60;f<420;f+=2){
      const value=magnitude(engine,start,f);
      if(value>peak){peak=value;hz=f}
    }
    return hz;
  }
  check(Math.abs(strongest(1)-strongest(5))>25,'Expected different engine spectra');
  for(const start of [1,5]){
    const power=rms(engine,start,start+.6),coast=rms(engine,start+1.6,start+2.2);
    check(coast>.003&&power>coast*1.2,'Load levels '+power+' / '+coast);
  }
  check(rms(engine,9.8,10)<.0002,'Shutdown did not settle');
  const limit=await render(profiles.gtr,4,{gameplay:0,weather:0},t=>({
    motion:{profile:profiles.gtr,rpm:t<2?7070:7100,gear:6,throttle:1,boost:1,lane:0,speed:310}
  }));
  check(rms(limit,2.8,3.6)>.003,'Missing audio at redline');
  const truck={type:4,lane:-3.6,speed:90},ev={type:7,lane:3.6,speed:-135};
  const fleet=await render(profiles.sedan,5,{engine:0,weather:0},t=>{
    const approaching=t<2.5;
    truck.ahead=(t-1)*25;
    ev.ahead=(3.5-t)*37.5;
    return {motion:{profile:profiles.sedan,rpm:800,gear:1,speed:0,lane:0},
      traffic:[{userData:approaching?truck:ev}]};
  });
  for(const [t,side] of [[1,0],[3.5,1]]){
    const close=rms(fleet,t-.1,t+.1,side);
    check(close>2*rms(fleet,t-.1,t+.1,1-side),'Stereo position at '+t);
    check(close>3*rms(fleet,t-.95,t-.75,side),'Approach at '+t);
    check(close>3*rms(fleet,t+.82,t+1,side),'Departure at '+t);
  }
}
