import {clamp} from './audio-nodes.js';

export function recordingId(profile){
  if(profile.id==='premium')return 'gtr';
  if(profile.id==='bugatti'||profile.id==='gtr')return profile.id;
}

export function makeBank(clips){
  const sorted=clips.filter(c=>c.rpm).sort((a,b)=>a.rpm-b.rpm);
  const layer=type=>sorted.filter(c=>c.type===type||c.type==='idle');
  return {
    on:layer('on'),off:layer('off'),startup:clips.find(c=>c.type==='startup'),
    shifts:clips.filter(c=>['upshift','transition'].includes(c.type))
  };
}

// Idle participates in both banks. Combine its power once so it never doubles.
export function mixRecordings(bank,rpm,load){
  const weights=new Map();
  function blend(clips,level){
    let i=0;
    while(i<clips.length-2&&rpm>clips[i+1].rpm)i++;
    const a=clips[i],b=clips[i+1];
    const angle=clamp((rpm-a.rpm)/(b.rpm-a.rpm))*Math.PI/2;
    for(const [clip,w] of [[a,level*Math.cos(angle)],[b,level*Math.sin(angle)]]){
      if(w>.00001)weights.set(clip,Math.hypot(weights.get(clip)??0,w));
    }
  }
  const angle=clamp(load)*Math.PI/2;
  blend(bank.off,Math.cos(angle));
  blend(bank.on,Math.sin(angle));
  return weights;
}

export function playbackRate(clip,rpm){
  // Sparse high-end coverage. Soften the slope above +7 semitones while
  // retaining pitch movement at redline, especially on the W16 overrun.
  const ratio=rpm/clip.rpm;
  return ratio<=1.5?ratio:1.5+.48*Math.tanh((ratio-1.5)/.48);
}
