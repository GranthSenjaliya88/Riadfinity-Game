import {clamp,vary,smooth,gain,filter} from './audio-nodes.js';
import {createEngine} from './engine-audio.js';
import {createRecordedEngine} from './recorded-engine.js';
import {recordingId} from './recording-mix.js';
import {createRoadAudio} from './road-audio.js';
import {audioProfile} from './vehicle-audio-profiles.js';

export const channels={volume:'Master',engine:'Engine',weather:'Weather',gameplay:'Gameplay effects',music:'Music'};

const level=x=>clamp(Number(x)/100||0);
export function createMixer(ctx,settings){
  const limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-13;
  limiter.knee.value=9;
  limiter.ratio.value=10;
  limiter.attack.value=.003;
  limiter.release.value=.22;
  // Catch isolated peaks inside the compressor attack. Leave the normal
  // operating range linear, with a smooth knee and a ceiling below -1 dBFS.
  const ceiling=ctx.createWaveShaper();
  ceiling.curve=Float32Array.from({length:4097},(_,i)=>{
    const x=i/2048-1;
    return Math.abs(x)<.68?x:Math.sign(x)*(.68+.19*Math.tanh((Math.abs(x)-.68)/.19));
  });
  limiter.connect(ceiling);
  ceiling.connect(ctx.destination);
  const master=gain(ctx,limiter,.64*level(settings.volume));
  const gate=gain(ctx,master);
  const buses={volume:master,menu:gain(ctx,master,level(settings.gameplay))};
  for(const key of ['engine','weather','gameplay','music'])buses[key]=gain(ctx,gate,level(settings[key]));

  function set(key,value){
    const v=level(value);
    smooth(buses[key].gain,key==='volume'?.64*v:v,ctx.currentTime);
    if(key==='gameplay')smooth(buses.menu.gain,v,ctx.currentTime);
  }

  // One-shot envelopes start and end at zero. Sources release on their own.
  const pending=new Set();
  function transient(source,end){
    pending.add(source);
    source.onended=()=>pending.delete(source);
    source.stop(end);
  }
  function clear(){
    for(const source of pending)source.stop();
    pending.clear();
  }
  function pulse(out,hz,end,peak,duration,delay=0,type='sine',attack=.006){
    const t=ctx.currentTime+delay;
    const env=gain(ctx,out),osc=ctx.createOscillator();
    osc.type=type;
    osc.frequency.setValueAtTime(hz,t);
    osc.frequency.exponentialRampToValueAtTime(end,t+duration);
    osc.connect(env);
    envelope(env.gain,t,peak,attack,duration);
    osc.start(t);
    if(out===buses.menu)osc.stop(t+duration+.01);
    else transient(osc,t+duration+.01);
  }
  function envelope(p,t,peak,attack,duration){
    p.setValueAtTime(0,t);
    p.linearRampToValueAtTime(peak,t+attack);
    p.exponentialRampToValueAtTime(.00005,t+duration-.005);
    p.linearRampToValueAtTime(0,t+duration);
  }
  function click(){
    const f=680*vary();
    pulse(buses.menu,f,f*.65,.095,.085,0,'triangle');
  }
  return {buses,gate,set,click,pulse,envelope,transient,clear};
}

export function createDrive(ctx,mix,settings={}){
  const {buses:{engine,weather,gameplay},pulse,envelope}=mix;
  // Independent offsets and rates decorrelate layers sharing one 384 KB noise table.
  const noise=ctx.createBuffer(1,96000,24000);
  const data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  function texture(out,hz,q,type='bandpass',duration=0,delay=0){
    const amp=gain(ctx,out),tone=filter(ctx,amp,type,hz,q);
    const src=ctx.createBufferSource();
    src.buffer=noise;
    src.loop=true;
    src.playbackRate.value=vary();
    src.connect(tone);
    src.start(ctx.currentTime+delay,Math.random()*4);
    if(duration)mix.transient(src,ctx.currentTime+delay+duration+.01);
    return {amp:amp.gain,hz:tone.frequency};
  }
  function burst(out,hz,peak,length,delay=0,attack=.008,q=.8){
    const layer=texture(out,hz*vary(),q,'bandpass',length,delay);
    envelope(layer.amp,ctx.currentTime+delay,peak,attack,length);
    return layer;
  }
  function layer(out,freq,q,type){
    const {amp,hz}=texture(out,freq,q,type);
    const adjust=(volume,f=freq,tau=.09)=>{
      smooth(amp,volume,ctx.currentTime,tau);
      smooth(hz,f,ctx.currentTime,tau);
    };
    adjust.reset=()=>amp.setValueAtTime(0,ctx.currentTime);
    return adjust;
  }

  const recorded=createRecordedEngine(ctx,engine);
  let legacy,motor;
  const road=createRoadAudio(ctx,mix,{layer,burst});
  const hornLevel=gain(ctx,gameplay);
  for(const hz of [405,511]){
    const horn=ctx.createOscillator();
    horn.type='triangle';horn.frequency.value=hz;
    horn.connect(hornLevel);horn.start();
  }
  const insulation=filter(ctx,weather,'lowpass',11000,-3);
  const outside=gain(ctx,insulation,1);
  const breeze=layer(outside,310,.8,'lowpass'),snow=layer(outside,660,4);
  const sand=layer(outside,1800,1.5),rain=layer(outside,3200,.7,'highpass');
  const wash=layer(outside,920,.55);
  let nextDrop,coins,thunder;
  function start(car,camera=settings.camera){
    mix.clear();
    hornLevel.gain.setValueAtTime(0,ctx.currentTime);
    for(const fn of [breeze,snow,sand,rain,wash])fn.reset();
    road.reset();
    const profile=audioProfile(car);
    const next=recordingId(profile)?recorded:(legacy??=createEngine(ctx,engine,{layer,burst}));
    if(motor&&motor!==next)motor.stop();
    motor=next;
    coins=nextDrop=0;thunder=Infinity;
    return motor.start(profile,camera);
  }

  function update({w,tunnel,zone,traffic,result,totalCoins,horn,motion,camera}){
    const t=ctx.currentTime,cockpit=camera==='Cockpit';
    if(motion.profile&&audioProfile(motion.profile)!==motor.profile)start(motion.profile,camera);
    const state=motor.update(motion,camera);
    const environment=road.update(motion,w,zone,tunnel,traffic,cockpit,
      settings.audioQuality==='Auto'&&settings.tier===0?'Low':settings.audioQuality);
    smooth(hornLevel.gain,horn?.14:0,t,.015);
    const impact=result?.impact??Math.min(100,(motion.wall??0)*6);
    if(impact){
      const force=.28+.72*impact/100;
      pulse(gameplay,145*vary(),34,.58*force,.48);
      burst(gameplay,440,.84*force,.62);
      burst(gameplay,2950,.31*force,.34,.055);
    }
    if(totalCoins>coins){
      const f=1110*vary();
      pulse(gameplay,f,f*1.06,.13,.18);
      pulse(gameplay,f*1.5,f*1.51,.09,.32,.055);
    }
    coins=totalCoins;

    const gust=1+w.gust*.27;
    smooth(insulation.frequency,cockpit?1780:11000,t,.089);
    smooth(outside.gain,(1-.9*tunnel)*(cockpit?.65:1),t,.13);
    breeze((.055+.34*w.wind)*gust*(1-.36*w.mist),(220+380*w.wind)*gust);
    snow((w.snow*.19+.035*zone.weight(4))*gust,530*gust);
    sand((.054*zone.weight(2)+.14*w.dust)*gust,1650*gust);
    rain(.083*w.rain,3800-1500*w.rain);
    wash(.21*w.rain**2,810*gust);
    if(w.rain>.06 && t>=nextDrop){
      burst(outside,1300+Math.random()*2800,.086*w.rain,.064,0,.002,3);
      burst(outside,510+Math.random()*540,(cockpit?.17:.09)*w.rain,.094,0,.002,2.45);
      nextDrop=t+(.025+Math.random()*.09)/w.rain;
    }
    if(w.strike)thunder=t+.7+1.6*Math.abs(w.gust);
    if(t>=thunder){
      thunder=Infinity;
      burst(outside,350,.46,.86);
      for(const delay of [0,.33,.89]){
        const rumble=burst(outside,134,.85,3.3*vary(),delay,.15,1.3);
        smooth(rumble.hz,53,t+delay,.85);
      }
    }
    return {state,environment};
  }
  return {start,update,shutdown:()=>motor.shutdown()};
}
