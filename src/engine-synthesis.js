import {random,seedNumber} from './random.js';

// A common crank clock keeps all 14 loops in phase through pitch sweeps.
// One four-stroke cycle = 720 degrees = 2048 samples. At 1920 RPM this
// is 32768 Hz. Acoustic filters run at the *anchor's* effective sample rate.
const cycle=2048;
export const referenceRPM=1920;
const rate=cycle*referenceRPM/120;
const tau=2*Math.PI;

function scale(signal,target){
  let power=0;
  for(const x of signal)power+=x*x;
  return target/Math.sqrt(power/signal.length||1);
}

// Damped manifold/case mode driven by a train of pressure impulses.
// Run the tail in first, so even the lowest mode wraps without a seam.
function resonate(input,out,hz,q,level,sampleRate){
  const w=tau*Math.min(.4,hz/sampleRate);
  const radius=Math.exp(-w/(2*q));
  const a=2*radius*Math.cos(w),b=radius*radius;
  const response=new Float32Array(input.length);
  const n=input.length;
  let prev=0,prev2=0;
  for(let i=-Math.min(n,Math.ceil(24*q/w));i<n;i++){
    const y=input[i<0?n+i:i]+a*prev-b*prev2;
    // Differentiate to reject DC and model radiation at the pipe outlet.
    if(i>=0)response[i]=y-prev;
    prev2=prev;prev=y;
  }
  const amp=scale(response,level);
  for(let i=0;i<n;i++)out[i]+=amp*response[i];
}

// Standalone PCM generator. A recording provider can supply the same pair
// of phase-aligned, crank-resampled mono stems for any anchor/load instead.
export function combustion(p,rpm,on,cycles=12){
  const n=cycle*cycles,fs=cycle*rpm/120;
  const rng=random(seedNumber(p.id+'-'+rpm+'-'+on));
  const rev=(rpm-p.idle)/(p.redline-p.idle);
  const firing=p.cylinders*rpm/120;
  const exhaust=new Float32Array(n),block=new Float32Array(n);
  const fire=new Float32Array(n),pipe=new Float32Array(n);
  const bank=p.cylinders>=8?new Float32Array(n):null;
  const interval=cycle/p.cylinders;
  function excite(array,at,force){
    const i=Math.floor(at),f=at-i;
    array[i%n]+=force*(1-f);
    array[(i+1)%n]+=force*f;
  }
  for(let i=0;i<cycles*p.cylinders;i++){
    const path=p.pattern[i%p.pattern.length];
    const jitter=(rng()-.5)*(.028+.038*(1-rev)+.041*(1-on));
    const at=(i+.12+jitter)*interval;
    const force=(.93+.14*rng())*(.73+.27*path);
    excite(fire,at,force);
    // Exhaust valve opening, unequal header lengths and collector reflection.
    const outlet=at+cycle*.18+fs*(1-path)*.00124;
    const pressure=force*path*(1+(rng()-.5)*(.22+.24*(1-on)));
    // Longer runners and separate collectors preserve the low orders of
    // a group of cylinders under the combined high-frequency firing train.
    if(bank)excite(bank,outlet,pressure*(i%4===0?1:.07)*(i%8===0?1:.45));
    excite(pipe,outlet,pressure);
    excite(pipe,outlet+fs*(.0016+.001*path),-pressure*(.22+.19*on));
    // Broadband blowdown concentrated just after each valve opens.
    let jet=pressure*(.097+.115*on+.12*rev)*p.rasp;
    const fall=Math.exp(-1/(fs*.0018));
    for(let k=0;k<interval;k++){
      pipe[(Math.floor(outlet)+k)%n]+=jet*(rng()*2-1);
      jet*=fall;
    }
  }
  const bite=(.32+.68*on)*(.52+.62*rev)*p.rasp;
  if(bank){
    const weight=p.cylinders===16?1.6:.64;
    resonate(bank,exhaust,Math.max(48,firing*.25),2.9,weight*(.45+.59*rev),fs);
    resonate(bank,exhaust,Math.max(44,firing*.125),2.1,weight*rev*.88,fs);
    resonate(bank,block,p.pipe*1.6,2.05,weight*(.23+.34*rev),fs);
  }
  resonate(pipe,exhaust,p.pipe*(1+.13*on+.09*rev),1.25,1.13-.3*rev,fs);
  resonate(pipe,exhaust,Math.max(42,firing),1.6,.57+.24*on,fs);
  resonate(pipe,exhaust,p.intake*.72,1.85,.41+.27*rev,fs);
  resonate(pipe,exhaust,p.metal*.7,2.45,.53*bite,fs);
  resonate(pipe,exhaust,p.metal*1.68,2.1,.27*bite,fs);
  resonate(fire,block,Math.max(44,firing),1.35,.64,fs);
  resonate(fire,block,p.intake*(on?1:.81),1.8,.47+.36*on,fs);
  resonate(fire,block,p.metal,2.65,.12+.25*bite,fs);
  resonate(fire,block,p.metal*1.86,3.3,.07+.13*bite,fs);
  for(const stem of [exhaust,block]){
    const drive=scale(stem,.4+.15*on);
    let dc=0;
    for(let i=0;i<n;i++)dc+=stem[i]=Math.tanh(stem[i]*drive);
    for(let i=0;i<n;i++)stem[i]-=dc/n;
  }
  return {block,exhaust};
}

function buffer(ctx,{block,exhaust}){
  const pcm=ctx.createBuffer(2,block.length,rate);
  pcm.copyToChannel(block,0);
  pcm.copyToChannel(exhaust,1);
  return pcm;
}

// Only the selected car is precomputed. No AudioContext or network is needed
// during asset loading. Hold a single bank across restarts and offline renders.
let cached;
export function preloadEngine(profile,provider=combustion){
  if(cached?.profile===profile&&cached.provider===provider)return cached;
  const layers=profile.layers.flatMap(({name,rpm})=>[0,1].map(on=>({
    name,rpm,on,stems:provider(profile,rpm,on)
  })));
  cached={profile,provider,layers};
  return cached;
}
export function engineBuffers(ctx,profile){
  const bank=cached?.profile===profile?cached:preloadEngine(profile);
  return bank.layers.map(({name,rpm,on,stems})=>({name,rpm,on,pcm:buffer(ctx,stems)}));
}

export function trafficBuffer(ctx,profile){
  const {block,exhaust}=combustion(profile,profile.cruise,1,4);
  const pcm=ctx.createBuffer(1,block.length,rate);
  const data=pcm.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=.38*block[i]+.62*exhaust[i];
  return pcm;
}
