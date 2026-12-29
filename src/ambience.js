// Local, non-musical environmental sound. Generate each looping noise
// buffer once after the player's first gesture. No network or autoplay.
export function createAmbience(volume=1){
  let ctx,master,rain,wind,grit,rumble,muted=false,thunderAt=Infinity;
  function layer(type,hz,q){
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    const buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    source.buffer=buffer;source.loop=true;
    filter.type=type;filter.frequency.value=hz;filter.Q.value=q;
    gain.gain.value=0;
    source.connect(filter).connect(gain).connect(master);source.start();
    return {gain:gain.gain,freq:filter.frequency};
  }
  function resume(){
    if(muted||!window.AudioContext)return;
    if(!ctx){
      ctx=new AudioContext();
      master=ctx.createGain();master.gain.value=.42*volume;master.connect(ctx.destination);
      rain=layer('highpass',1650,.6);
      wind=layer('lowpass',480,.8);
      grit=layer('bandpass',2300,1.3);
      rumble=layer('lowpass',114,2.8);
    }
    ctx.resume().catch(()=>{});
  }
  function pause(){
    thunderAt=Infinity;
    if(ctx)ctx.suspend().catch(()=>{});
  }
  function update(w,speed,open){
    if(!ctx||muted)return;
    const now=ctx.currentTime,air=.12+.88*open,pace=speed/150;
    const gust=1+w.gust*.29;
    wind.freq.setTargetAtTime((190+260*w.wind+160*pace)*gust,now,.19);
    wind.gain.setTargetAtTime((.043+.12*pace+.28*w.wind)*gust*air*(1-w.mist*.36),now,.13);
    rain.gain.setTargetAtTime(.125*w.rain*air,now,.15);
    grit.gain.setTargetAtTime((.15*w.dust*gust+.027*w.snow+.023*w.wet*pace)*air,now,.16);
    grit.freq.setTargetAtTime(1050+2100*w.dust+750*w.rain,now,.22);
    if(w.strike)thunderAt=now+.7+Math.abs(w.gust)*1.65;
    if(now>=thunderAt){
      thunderAt=Infinity;
      rumble.freq.setValueAtTime(186,now);
      rumble.freq.exponentialRampToValueAtTime(54,now+2.6);
      rumble.gain.cancelScheduledValues(now);
      rumble.gain.setValueAtTime(0,now);
      rumble.gain.linearRampToValueAtTime(.92*air,now+.07);
      rumble.gain.exponentialRampToValueAtTime(.001,now+3.7);
    }
  }
  return {resume,pause,update,mute(flag,playing){
    muted=flag;
    if(flag)pause();else if(playing)resume();
  }};
}
