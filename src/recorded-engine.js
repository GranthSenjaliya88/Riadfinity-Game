import {gain,filter,smooth,clamp} from './audio-nodes.js';
import {engineState} from './engine-state.js';
import {makeBank,mixRecordings,playbackRate,recordingId} from './recording-mix.js';
import catalog from '../audio_sources.json';

const files=import.meta.glob('../assets/audio/vehicles/*/*/*.wav',{query:'?url',import:'default',eager:true});
const banks=import.meta.glob('../assets/audio/vehicles/*/*.flac',{query:'?url',import:'default',eager:true});
const requests=new Map(),contexts=new WeakMap();
async function download(url){
  if(!url)throw Error('Missing recording in build');
  const response=await fetch(url);
  if(!response.ok)throw Error(url+' HTTP '+response.status);
  return response.arrayBuffer();
}
export function preloadRecordings(profile){
  const id=recordingId(profile);
  if(!requests.has(id)){
    const task=download(banks['../'+catalog.sources[id].bank]);
    requests.set(id,task);
    task.catch(()=>requests.delete(id));
  }
  return requests.get(id);
}
async function decodeBank(ctx,profile){
  const id=recordingId(profile),source=catalog.sources[id];
  const clips=catalog.recordings.filter(c=>c.source===id);
  try{
    const data=await preloadRecordings(profile);
    const audio=await ctx.decodeAudioData(data.slice(0));
    const ratio=audio.sampleRate/source.sampleRate;
    return makeBank(clips.map(clip=>{
      const start=Math.round(clip.firstFrame*ratio);
      const buffer=ctx.createBuffer(1,Math.round(clip.frames*ratio),audio.sampleRate);
      if(start+buffer.length>audio.length)throw Error('Truncated engine bank');
      audio.copyFromChannel(buffer.getChannelData(0),0,start);
      return {...clip,buffer};
    }));
  }catch{
    // Older Web Audio implementations may decode PCM only.
    return makeBank(await Promise.all(clips.map(async clip=>{
      const data=await download(files['../'+clip.path]);
      return {...clip,buffer:await ctx.decodeAudioData(data)};
    })));
  }
}
export function loadRecordings(ctx,profile){
  if(!contexts.has(ctx))contexts.set(ctx,new Map());
  const cache=contexts.get(ctx),id=recordingId(profile);
  if(!cache.has(id)){
    const task=decodeBank(ctx,profile);
    cache.set(id,task);
    task.then(bank=>cache.set(id,bank),()=>cache.delete(id));
  }
  return cache.get(id);
}

export function createRecordedEngine(ctx,out){
  const tone=filter(ctx,out,'lowpass',9500,-3);
  const detail=filter(ctx,tone,'highshelf',2600,0);
  const playing=new Set(),loops=new Map();
  let bank,profile,read,generation=0,started,starter,shift,index,failed;
  function voice(clip,loop,volume,rate=1){
    const src=ctx.createBufferSource(),amp=gain(ctx,detail,volume);
    const v={src,amp,clip};
    src.buffer=clip.buffer;src.loop=loop;src.playbackRate.value=rate;
    src.connect(amp);
    src.onended=()=>{
      playing.delete(v);
      src.disconnect();amp.disconnect();
      if(v===shift)shift=null;
      if(v===starter)starter=null;
    };
    playing.add(v);
    src.start();
    return v;
  }
  function retire(v,tau){
    if(!v||v.stopping)return;
    v.stopping=true;
    smooth(v.amp.gain,0,ctx.currentTime,tau);
    v.src.stop(ctx.currentTime+tau*7);
  }
  function stop(tau=.004){
    generation++;
    for(const v of playing)retire(v,tau);
    loops.clear();
    starter=shift=bank=profile=null;
  }
  function start(next){
    stop();
    profile=next;
    failed=false;
    index=0;
    read=engineState(next);
    started=ctx.currentTime;
    const ticket=generation;
    function activate(loaded){
      if(ticket===generation)bank=loaded;
    }
    const result=loadRecordings(ctx,profile);
    if(!result.then)return activate(result);
    return result.then(activate,error=>{
      if(ticket===generation){failed=true;console.error('Vehicle recording unavailable',error)}
    });
  }
  function update(motion,camera){
    const now=ctx.currentTime,age=now-started;
    // Startup comes from the microphone. Skip the legacy synthesized RPM flare.
    const s=read(motion,age+3);
    s.recordings=failed?'Audio unavailable':bank?'':'Loading recordings…';
    if(!bank)return s;
    const speed=Math.abs(motion.speed??0),cockpit=camera==='Cockpit';
    const {rpm,throttle,boost,clutch,braking,blip}=s;
    const load=clamp(s.demand*clutch+blip*.7);
    s.load=load;s.pitchRPM=rpm;
    if(bank.startup&&age<.45&&speed<2&&throttle<.1&&!starter){
      starter=voice(bank.startup,false,.66);
    }
    if(starter&&(speed>3||throttle>.1))retire(starter,.034);
    const ignition=starter&&!starter.stopping?clamp((age-1.75)/.55):1;
    if(s.shift==='up'&&bank.shifts.length){
      // Cut to one captured transition per gear edge. Never stack a second
      // event on a rapid shift or play an upshift backwards on kickdown.
      if(!shift){
        const clip=bank.shifts[index++%bank.shifts.length];
        shift=voice(clip,false,(clip.type==='transition'?.29:.39)*(.36+.64*s.demand));
      }
    }else if(s.shift)retire(shift,.006);
    smooth(tone.frequency,cockpit?1850:Math.min(10400,ctx.sampleRate*.44),now,.055);
    smooth(detail.gain,-2+3*load+2.3*boost+1.4*s.release,now,.045);
    const volume=ignition*(cockpit?.79:1)*(.49+.24*load+.08*braking+.08*blip+.06*boost)*
      (.58+.42*clutch)*(s.limiting?.92:1);
    const mix=mixRecordings(bank,rpm,load);
    const labels=[];
    for(const [clip,weight] of mix){
      const rate=playbackRate(clip,rpm);
      if(!loops.has(clip))loops.set(clip,voice(clip,true,0,rate));
      const v=loops.get(clip);
      smooth(v.src.playbackRate,rate,now,s.remaining?.007:.016);
      smooth(v.amp.gain,weight*volume,now,s.remaining?.007:.018);
      if(weight>.08)labels.push(clip.type+' ~'+clip.rpm);
    }
    for(const [clip,v] of loops){
      if(!mix.has(clip)){retire(v,.014);loops.delete(clip)}
    }
    s.recordings=ignition<.5?'Recorded start':labels.join(' · ');
    s.recordedShift=shift?.clip.type;
    return s;
  }
  return {start,update,stop,shutdown(){stop(.047);return .33},get profile(){return profile}};
}
