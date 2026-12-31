import {clamp} from './audio-nodes.js';

// Bilinear blend in crank speed and load. Squared weights always sum to one.
export function layerWeights(profile,rpm,load,weights=new Float32Array(14)){
  const {layers}=profile;
  let i=0;
  while(i<layers.length-2&&rpm>layers[i+1].rpm)i++;
  const blend=clamp((rpm-layers[i].rpm)/(layers[i+1].rpm-layers[i].rpm))*Math.PI/2;
  const angle=clamp(load)*Math.PI/2;
  weights.fill(0);
  weights[2*i]=Math.cos(blend)*Math.cos(angle);
  weights[2*i+1]=Math.cos(blend)*Math.sin(angle);
  weights[2*i+2]=Math.sin(blend)*Math.cos(angle);
  weights[2*i+3]=Math.sin(blend)*Math.sin(angle);
  return weights;
}

// Read the final 120 Hz drivetrain state. No speed-derived player gearbox,
// throttle reconstruction from keys, or state written back to the simulation.
export function engineState(profile){
  const {idle,redline,gears,peakTorque,shiftTime,startup,turbo}=profile;
  let gear,previousRPM=idle,charged=false,hot=false,pressure=0,matching=false;
  const weights=new Float32Array(14);
  return (motion,age)=>{
    const next=motion.gear;
    const changing=gear!==undefined&&next!==gear;
    const shift=changing?(gear<1||next<1?'direction':next>gear?'up':'down'):null;
    if(changing)matching=shift==='down';
    const expected=changing&&gear>0&&next>0?previousRPM*gears[next-1]/gears[gear-1]:previousRPM;
    const rpm=Math.min(redline,Math.max(idle,motion.rpm??expected));
    const remaining=clamp((motion.shift??0)/shiftTime);
    // Same clutch envelope as transmission(). The audio graph also schedules
    // the dip between frames to retain the engagement on a slow display.
    const transition=Math.sin(Math.PI*remaining);
    const clutch=1-.83*transition;
    const throttle=clamp(motion.throttle??0);
    const torque=clamp((motion.torque??peakTorque)/peakTorque);
    const demand=throttle*(.35+.65*torque);
    const boost=turbo?clamp(motion.boost??0):0;
    const release=charged&&throttle<.35?Math.max(pressure,boost):0;
    if(release)charged=false;
    if(boost>.3&&throttle>.6)charged=true;
    const lift=hot&&throttle<.24;
    if(lift)hot=false;
    if(throttle>.72&&rpm>idle+.53*(redline-idle))hot=true;
    gear=next;previousRPM=rpm;pressure=boost;

    // The existing journey starts rolling. Blend through ignition quickly
    // into the live crank speed, allowing a longer cold flare at rest.
    const fired=age-startup.crank;
    const ignition=clamp(fired/.08);
    const settle=startup.settle*(rpm>startup.flare?.44:1);
    const flare=clamp(fired/.11)*clamp(1-(fired-.11)/settle)**2;
    const live=clamp(fired/.23);
    const pitchRPM=Math.min(redline,idle+(rpm-idle)*live+(startup.flare-idle)*flare*(1-live*clamp((rpm-idle)/idle)));
    const rev=clamp((pitchRPM-idle)/(redline-idle));
    const braking=rev*(1-throttle)**2*(motion.braking?1:.76);
    const limiting=throttle>.6&&rpm>=redline-3&&remaining===0;
    const blip=matching?profile.downshift.blip*transition*clamp((rpm-idle)/1200):0;
    const load=clamp(demand*clutch+.48*flare+blip*.78);
    return {profile,rpm,pitchRPM,rev,throttle,demand,load,gear,shift,remaining,clutch,boost,release,
      ignition,limiting,braking,lift,blip,weights:layerWeights(profile,pitchRPM,load,weights)};
  };
}
