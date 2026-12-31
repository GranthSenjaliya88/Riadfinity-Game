// "Afterglow" — original Roadfinity score. Eight eighth notes per bar at 92 BPM.
// A moving bass line supports close pad voicings and a sparse, two-part lead.
const eighth=30/92;
const chords=[
  [41,57,60,64,67], [45,55,60,64,69], [48,55,59,62,64], [43,55,60,62,69],
  [38,53,57,60,64], [41,53,57,60,67], [45,55,59,60,64], [40,55,59,62,67],
  [41,57,60,64,69], [43,55,59,62,69], [45,55,60,64,71], [48,55,59,62,67],
  [38,53,57,60,65], [40,55,59,62,67], [41,57,60,64,67], [43,55,59,62,69]
];
const phrases=[
  [0,0,76,0,0,72,74,0], [71,0,0,0,69,0,0,0],
  [0,67,0,0,71,74,0,0], [0,0,72,0,0,0,69,0],
  [77,0,0,76,0,72,0,0], [0,0,69,0,0,0,67,0],
  [0,71,72,0,0,76,0,0], [74,0,0,0,0,0,0,0]
];

export function createScore(ctx,bus){
  const active=new Set();
  const sides=[-.42,0,.42].map(value=>{
    const pan=ctx.createStereoPanner();
    pan.pan.value=value;
    pan.connect(bus);
    return pan;
  });
  const echo=ctx.createDelay(1);
  echo.delayTime.value=eighth*1.5;
  const send=ctx.createGain();
  send.gain.value=.21;
  echo.connect(send).connect(sides[2]);

  function tone(at,note,volume,attack,length,side=1,type='sine',pluck=false){
    const osc=ctx.createOscillator(),amp=ctx.createGain();
    osc.type=type;
    osc.frequency.value=440*2**((note-69)/12);
    amp.gain.setValueAtTime(0,at);
    amp.gain.linearRampToValueAtTime(volume,at+attack);
    amp.gain.exponentialRampToValueAtTime(.00001,at+length);
    osc.connect(amp).connect(sides[side]);
    if(pluck)amp.connect(echo);
    active.add(osc);
    osc.onended=()=>active.delete(osc);
    osc.start(at);
    osc.stop(at+length+.01);
  }

  let step=0,next=ctx.currentTime;
  function arrange(at,energy){
    const bar=Math.floor(step/8),beat=step%8;
    const chord=chords[bar%chords.length];
    const variation=Math.floor(bar/16)%2;
    if(beat===0){
      for(let i=1;i<chord.length;i++){
        tone(at+.014*i,chord[i],.057,.44,5.5,i%2*2,'triangle');
      }
    }
    if(beat===0 || beat===4){
      tone(at,chord[0],.13,.038,1.92);
      tone(at,chord[0]+12,.043,.025,1.32,1,'triangle');
    }
    if(beat===3 || beat===7){
      tone(at,chord[beat===3?2:4]+12,.013+.042*energy,.012,.79,2);
    }
    const note=phrases[(bar+variation*4)%8][beat];
    if(note && (bar%16<12 || variation)){
      tone(at,note,.087,.022,2.22,0,'sine',true);
      tone(at,note+12,.024,.009,.66,0);
    }
    // The soft low pulse fills in between downbeats as the car accelerates.
    if(beat%4===0 || (energy>.58 && beat%4===2)){
      tone(at,34,.035+.085*energy,.009,.37);
    }
  }

  function update(speed){
    const now=ctx.currentTime;
    // Skip missed notes after a stalled frame instead of playing them together.
    if(next<now-.04){
      const skipped=Math.ceil((now-next)/eighth);
      next+=skipped*eighth;
      step+=skipped;
    }
    while(next<now+.42){
      arrange(Math.max(now,next),Math.min(1,speed/150));
      next+=eighth;
      step++;
    }
  }
  function reset(){
    for(const osc of active)osc.stop();
    active.clear();
    step=0;
    next=ctx.currentTime;
  }
  return {update,reset};
}
