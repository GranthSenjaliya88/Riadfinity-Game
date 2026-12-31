import {gain,filter,smooth,clamp,vary} from './audio-nodes.js';
import {engineBuffers,referenceRPM} from './engine-synthesis.js';
import {engineState} from './engine-state.js';

const perspectives={
  // Block, tailpipes, induction, compressor, gearbox, cutoff, cabin resonance
  Chase:      [.32,.55,1,1,.9,11800,0],
  Cockpit:    [.43,.23,.71,.62,1.55,1660,4],
  Hood:       [.57,.29,1.55,1.12,1.06,13200,0],
  'Low rear': [.22,.7,.81,1.23,.76,10500,0],
  Cinematic:  [.27,.49,.88,.93,.78,9400,0],
  Bumper:     [.48,.24,1.32,.96,.92,10900,0]
};

export function createEngine(ctx,out,{layer,burst}){
  const cabin=filter(ctx,out,'peaking',165,.83);
  const tone=filter(ctx,cabin,'lowpass',11000,-2);
  const running=gain(ctx,tone,1);
  const gearbox=gain(ctx,tone,1);
  const power=gain(ctx,running,1);
  const cut=gain(ctx,power,1);
  const block=gain(ctx,cut),tail=gain(ctx,filter(ctx,cut,'lowpass',3650,-3));
  const inlet=gain(ctx,cut),compressor=gain(ctx,running);
  const split=ctx.createChannelSplitter(2);
  split.connect(block,0);
  split.connect(tail,1);
  const induction=layer(inlet,540,1.15),rasp=layer(tail,1400,1.65);
  const mechanism=layer(block,990,2.2),overrun=layer(tail,210,2.6);
  const spool=layer(compressor,1230,3.2),whistle=layer(compressor,2300,38);
  const reverse=layer(gearbox,800,25);
  const clock=ctx.createConstantSource();
  clock.offset.value=0;
  clock.start();
  // Audio-rate soft cut. Automating its depth avoids frame-rate aliasing
  // and never commands or changes physics torque.
  const chopper=ctx.createBufferSource(),depth=gain(ctx,cut.gain);
  chopper.buffer=ctx.createBuffer(1,24000,24000);
  const shape=chopper.buffer.getChannelData(0);
  for(let i=0;i<shape.length;i++)shape[i]=-clamp(3*Math.sin(2*Math.PI*i/shape.length));
  chopper.loop=true;chopper.connect(depth);chopper.start();

  let profile,read,startTime,view,voices=[],lastCrackle;
  function perspective(camera){
    if(camera===view)return;
    view=camera;
    const [b,e,i,t,g,f,r]=perspectives[camera]??perspectives.Chase;
    const now=ctx.currentTime;
    for(const [node,value] of [[block,b],[tail,e*profile.exhaust],[inlet,i],[compressor,t],[gearbox,g]]){
      smooth(node.gain,value,now,.073);
    }
    smooth(tone.frequency,Math.min(ctx.sampleRate*.46,f),now,.071);
    smooth(cabin.gain,r,now,.075);
  }
  function select(next){
    if(next===profile)return;
    profile=next;
    const buffers=profile?engineBuffers(ctx,profile):[];
    const at=ctx.currentTime+.012;
    for(const {src,amp} of voices){
      smooth(amp.gain,0,ctx.currentTime,.0018);
      src.onended=()=>{
        clock.disconnect(src.playbackRate);
        src.disconnect();amp.disconnect();
      };
      src.stop(at);
    }
    voices=buffers.map(({pcm})=>{
      const src=ctx.createBufferSource(),amp=gain(ctx,split);
      src.buffer=pcm;
      src.loop=true;
      src.playbackRate.value=0;
      clock.connect(src.playbackRate);
      src.connect(amp);
      src.start(at);
      return {src,amp,active:false};
    });
    if(profile)chopper.playbackRate.value=profile.limiter.rate;
  }
  function start(next,camera){
    select(next);
    read=engineState(profile);
    const t=startTime=ctx.currentTime;
    lastCrackle=t;
    view=null;perspective(camera);
    for(const [param,value] of [[running.gain,1],[power.gain,1],[depth.gain,0],[clock.offset,profile.idle/referenceRPM]]){
      param.cancelScheduledValues(t);
      param.setValueAtTime(value,t);
    }
    for(const voice of voices){
      voice.amp.gain.setValueAtTime(0,t);
      voice.active=false;
    }
    for(const noise of [induction,rasp,mechanism,overrun,spool,whistle,reverse])noise.reset();
    const {crank,flare}=profile.startup;
    const {engagement}=profile.upshift;
    burst(gearbox,engagement*1.75,.37,.064,0,.002,1.7);
    const starter=burst(gearbox,engagement*.49,.97,crank+.09,.022,.05,10);
    starter.hz.exponentialRampToValueAtTime(engagement*.95,t+crank);
    for(let i=0;i<crank-.03;i+=.069){
      burst(gearbox,profile.intake,.57,.1,i+.026,.009,1.9);
    }
    const catchFire=burst(running,profile.pipe,.93,.37,crank,.026,1.4);
    catchFire.hz.exponentialRampToValueAtTime(profile.pipe*flare/profile.idle,t+crank+.12);
    burst(running,profile.intake,.27,.45,crank+.04,.055);
  }

  function release(pressure,delay){
    const {turbo,boostTime}=profile;
    const length=.15+boostTime*.59;
    const air=burst(compressor,turbo.whistle*.91,turbo.release*pressure*.56,length,delay,.023,1.52);
    const t=ctx.currentTime+delay;
    // Bypass air rushes first, then loses pressure as the wheel coasts.
    air.amp.exponentialRampToValueAtTime(turbo.release*pressure*.22,t+length*.42);
    air.hz.setValueAtTime(turbo.whistle*.91,t);
    air.hz.exponentialRampToValueAtTime(turbo.whistle*.29,t+length);
  }
  function engage(s,t){
    const down=s.shift==='down',up=s.shift==='up';
    const {engagement,level}=down?profile.downshift:profile.upshift;
    const duration=profile.shiftTime,remaining=s.remaining*duration;
    const delay=Math.max(0,remaining-duration*.46);
    const intensity=(.32+.68*Math.max(s.demand,s.braking))*level;
    // Exactly one engagement per observed edge. Sample the remaining part
    // of the simulated clutch's sine curve on the audio clock.
    const p=power.gain;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value,t);
    for(let i=1;i<=8;i++){
      const dip=.83*Math.sin(Math.PI*s.remaining*(1-i/8));
      p.linearRampToValueAtTime(1-dip*(up?.82:down?.34:.52),t+Math.max(.009,remaining)*i/8);
    }
    burst(gearbox,engagement,.72*intensity,.063+.28*duration,delay,.003,1.28);
    if(up){
      burst(tail,profile.pipe*1.37,1.76*intensity,.19,delay+.01,.007,1.27);
      if(profile.turbo&&s.boost>.25&&!s.release)release(.24*s.boost,delay);
    }else if(down){
      burst(inlet,profile.intake,.24*profile.downshift.blip*intensity,.07+duration,0,.024,1.31);
    }
  }
  function update(motion,camera){
    const t=ctx.currentTime;
    const s=read(motion,t-startTime);
    perspective(camera);
    const {rev,load,demand,boost,braking,ignition,blip,pitchRPM}=s;
    if(s.shift)engage(s,t);
    if(s.release)release(s.release,0);
    if(s.lift&&rev>.39&&t-lastCrackle>1.3&&Math.random()<.34*profile.rasp){
      lastCrackle=t;
      burst(tail,profile.intake*.73,.22,.095,.09*vary(),.004,1.43);
    }
    // Subtle idle wander only. No added sweep across a shift or a lift.
    const wander=clamp(1-rev*6)*(.004*Math.sin(15*t)+.002*Math.sin(29*t));
    smooth(clock.offset,pitchRPM/referenceRPM*(1+wander),t,s.remaining?.009:.018);
    const volume=ignition*(.276+.101*rev+.32*demand+.11*braking+.25*blip);
    for(let i=0;i<voices.length;i++){
      const voice=voices[i],target=volume*s.weights[i];
      if(target>.00001||voice.active)smooth(voice.amp.gain,target>.00001?target:0,t,s.remaining?.009:.018);
      voice.active=target>.00001;
    }
    smooth(depth.gain,s.limiting?profile.limiter.depth:0,t,.009);
    induction(ignition*(.018+.28*load)*(.42+rev),profile.intake*(.88+1.65*rev),.032);
    rasp(ignition*profile.rasp*(.022+.28*rev*load),profile.metal*(.7+.68*rev),.027);
    mechanism(ignition*(.061+.145*rev),profile.metal*(.64+.65*rev),.048);
    overrun(ignition*.48*braking,profile.pipe*(1.33+1.75*rev),.034);
    reverse(s.gear<0?.093*rev:0,450+1730*rev,.04);
    const turbo=profile.turbo;
    if(turbo){
      const spin=boost*(.62+.38*rev);
      const level=ignition*turbo.spool*spin*(.56+.26*load+.18*s.throttle);
      const freq=turbo.whistle*(.21+.79*Math.sqrt(spin));
      const tau=Math.min(.1,profile.boostTime*.19);
      spool(level*.175,freq*(.48+.05*turbo.count),tau);
      whistle(level*.32,freq,tau);
    }
    return s;
  }
  function shutdown(){
    const now=ctx.currentTime,duration=profile.shutdown;
    smooth(clock.offset,profile.idle*.42/referenceRPM,now,duration*.21);
    smooth(running.gain,0,now,duration*.24);
    reverse(0);
    burst(gearbox,profile.pipe*1.7,.57,duration,.016,.017,1.75);
    burst(gearbox,profile.upshift.engagement,.18,.092,duration*.68,.005,1.26);
    return duration;
  }
  function stop(){
    select(null);
    for(const noise of [induction,rasp,mechanism,overrun,spool,whistle,reverse])noise.reset();
  }
  return {start,update,shutdown,stop,get profile(){return profile}};
}
