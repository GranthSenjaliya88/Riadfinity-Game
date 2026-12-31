import {createScore} from './music.js';
import {channels,createMixer,createDrive} from './ambience.js';
import {read,save,audioQualities} from './progress.js';
import {audioProfile} from './vehicle-audio-profiles.js';
import {preloadEngine} from './engine-synthesis.js';
import {recordingId} from './recording-mix.js';
import {preloadRecordings} from './recorded-engine.js';

function audioDebug(ctx,mix){
  const panel=document.createElement('pre');
  panel.id='audio-debug';
  document.querySelector('#app').append(panel);
  const meter=ctx.createAnalyser();
  meter.fftSize=2048;
  mix.buses.engine.connect(meter);
  const samples=new Float32Array(meter.fftSize);
  const percent=n=>Math.round(n*100)+'%';
  let next=0;
  return ({state:s,environment:e},camera)=>{
    if(ctx.currentTime<next)return;
    next=ctx.currentTime+.083;
    meter.getFloatTimeDomainData(samples);
    let power=0;
    for(const x of samples)power+=x*x;
    const db=10*Math.log10(power/samples.length);
    const layers=[];
    s.weights.forEach((v,i)=>{
      if(v>.025)layers.push(s.profile.layers[i>>1].name+(i%2?' +':' −'));
    });
    panel.textContent=[
      s.profile.name+'  /  '+camera,
      Math.round(s.rpm)+' RPM   '+(s.gear<0?'R':'D'+s.gear)+'   Boost '+percent(s.boost),
      'Throttle '+percent(s.throttle)+'   Load '+percent(s.load),
      (s.recordings?'Recorded':'Synthesized')+'   Engine '+(db> -90?db.toFixed(1):'−∞')+' dBFS',
      s.recordings??(s.ignition?layers.join('  '):'Starter'),
      e.surface+'   Traffic '+e.traffic+(s.limiting?'   LIMIT':s.remaining?'   SHIFT':'')
    ].join('\n');
  };
}

export function installAudio(settings,car,debug=false){
  let ctx,mix,drive,playing=false,timer,score,meter;
  if(car){
    const profile=audioProfile(car);
    if(recordingId(profile))preloadRecordings(profile);
    else preloadEngine(profile);
  }
  function unlock(){
    if(document.hidden || !window.AudioContext)return false;
    try{
      if(!ctx){
        if(navigator.userActivation&&!navigator.userActivation.hasBeenActive)return false;
        ctx=new AudioContext({latencyHint:'interactive'});
        mix=createMixer(ctx,settings);
      }
      if(ctx.state!=='running')ctx.resume().catch(()=>{});
      return true;
    }catch{return false}
  }
  function idle(ms){
    clearTimeout(timer);
    timer=setTimeout(()=>{
      if(!playing){
        ctx?.suspend().catch(()=>{});
      }
    },ms);
  }
  function click(event){
    if(!event.isTrusted || !event.target.closest('button:not([data-key]),a,summary,select,input[type=checkbox]'))return;
    if(unlock()){
      mix.click();
      if(!playing)idle(220);
    }
  }
  document.addEventListener('click',click,true);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)pause();
  });
  window.addEventListener('pagehide',event=>{
    pause();
    if(!event.persisted&&ctx){
      clearTimeout(timer);
      ctx.close().catch(()=>{});
    }
  });
  function play(restart=false){
    if(!unlock())return;
    clearTimeout(timer);
    playing=true;
    if(!drive){
      drive=createDrive(ctx,mix,settings);
      if(debug)meter=audioDebug(ctx,mix);
      restart=true;
    }
    if(restart){
      drive.start(car);
      score?.reset();
    }
    if(settings.music>0){
      score??=createScore(ctx,mix.buses.music);
      score.update(0);
    }
    mix.gate.gain.cancelScheduledValues(ctx.currentTime);
    mix.gate.gain.setTargetAtTime(1,ctx.currentTime,.036);
  }
  function pause(finish=false){
    if(!ctx)return;
    playing=false;
    const now=ctx.currentTime;
    mix.gate.gain.cancelScheduledValues(now);
    const tail=finish&&drive?drive.shutdown():0;
    mix.gate.gain.setTargetAtTime(0,now+tail*.63,finish?.08:.014);
    idle(finish?tail*1000+500:105);
  }
  function set(key,value){
    settings[key]=value;
    mix?.set(key,value);
    if(key==='music' && value===0)score?.reset();
  }
  function controls(){
    const panel=document.querySelector('.mixer');
    const sliders=panel.querySelector('.mix-panel');
    const master=document.querySelector('#master-value');
    const showMaster=()=>{master.textContent='Master '+settings.volume+'%'};
    showMaster();
    for(const [key,name] of Object.entries(channels)){
      const label=document.createElement('label');
      label.innerHTML=name+'<input type="range" min="0" max="100"><output></output>';
      const input=label.querySelector('input'),output=label.querySelector('output');
      input.value=settings[key];
      output.value=input.value+'%';
      input.oninput=()=>{
        output.value=input.value+'%';
        set(key,input.valueAsNumber);
        showMaster();
        const p=read();
        p.settings[key]=input.valueAsNumber;
        save(p);
      };
      sliders.append(label);
    }
    const quality=document.createElement('label');
    quality.textContent='Audio quality';
    const choose=document.createElement('select');
    for(const value of audioQualities)choose.add(new Option(value,value));
    choose.value=settings.audioQuality;
    choose.onchange=()=>{
      const p=read();
      p.settings.audioQuality=settings.audioQuality=choose.value;
      save(p);
    };
    quality.append(choose);
    sliders.append(quality);
    const hint=document.createElement('small');
    hint.textContent='Raise Music to play Afterglow during your drive.';
    sliders.append(hint);
    const credits=document.createElement('a');
    credits.href='/vehicle-audio.txt';
    credits.textContent='Engine recording credits';
    credits.target='_blank';
    credits.rel='noopener';
    sliders.append(credits);
    document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target))panel.open=false});
    document.addEventListener('keydown',e=>{
      if(panel.open&&e.key==='Escape'){
        panel.open=false;
        panel.querySelector('summary').focus();
        e.stopPropagation();
      }
    });
    const start=()=>panel.open=false;
    document.querySelector('#start').addEventListener('click',start);
    document.querySelector('#restart').addEventListener('click',start);
  }
  function update(frame){
    if(!playing)return;
    const output=drive.update(frame);
    meter?.(output,frame.camera);
    if(settings.music>0)score?.update(frame.speed);
  }
  return {play,pause,controls,set,update};
}
