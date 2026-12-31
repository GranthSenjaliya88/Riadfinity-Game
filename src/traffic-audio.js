import {clamp,gain,filter,smooth} from './audio-nodes.js';
import {trafficBuffer,referenceRPM} from './engine-synthesis.js';

const voice=(id,cylinders,idle,cruise,pipe,intake,metal,rasp,volume,pattern)=>({
  id,cylinders,idle,cruise,redline:cruise*2.2,pipe,intake,metal,rasp,volume,pattern
});
const types={
  hatchback:voice('hatchback',3,860,2810,142,615,1610,.62,.12,[1,.68,.91]),
  sedan:voice('sedan',4,780,2240,116,525,1230,.44,.12,[1,.77,.94,.72]),
  suv:voice('suv',6,750,1890,95,423,1120,.56,.145,[1,.6,.8]),
  van:voice('van',4,730,2160,106,395,1030,.81,.156,[1,.79,.71,.9]),
  truck:voice('truck',6,540,1310,65,270,990,1.15,.252,[1,.6,.45,.93,.64,.51]),
  bus:voice('bus',6,610,1470,74,335,865,.92,.208,[1,.75,.63]),
  pickup:voice('pickup',8,660,1760,84,380,1080,.71,.183,[1,.64,.48,.82]),
  sports:voice('sports',8,840,2620,109,590,1540,.97,.19,[1,.5,.84,.53,.77,.89,.64,.52]),
  supercar:voice('supercar',10,950,3640,150,815,2280,1.08,.205,[1,.65]),
  electric:{id:'electric',volume:.12}
};
// Indices follow survival.models. The taxi uses the electric motor treatment.
const models=['hatchback','sedan','suv','van','truck','bus','pickup','electric','sports'];
export function trafficProfile(d){
  return types[d.audioType??models[d.type]??d.type]??(d.heavy?types.truck:types.sedan);
}

export function spatial(d,motion){
  const x=d.lane-motion.lane,y=(d.lift??0)-(motion.lift??0),z=d.ahead;
  const range=Math.max(1,Math.hypot(x,y,z));
  const speed=d.oncoming?-Math.abs(d.speed):d.speed;
  const listener=motion.roadSpeed??motion.speed/3.6,source=speed/3.6;
  const radial=(listener*z+(motion.lateral??0)*x)/range;
  const other=(source*z+(d.lateral??0)*x)/range;
  const doppler=Math.max(.55,Math.min(1.8,(343+radial)/(343+other)));
  const yaw=motion.yaw??0,c=Math.cos(yaw),s=Math.sin(yaw);
  return {x:x*c+z*s,y,z:x*s-z*c,range,doppler,relative:Math.abs(listener-source)};
}

export function createTrafficAudio(ctx,out,layer){
  const buffers=new Map(),pool=[];
  function slot(){
    const pan=ctx.createPanner();
    pan.panningModel='equalpower';
    pan.distanceModel='inverse';
    pan.refDistance=4;
    pan.rolloffFactor=1.15;
    pan.connect(out);
    const shade=filter(ctx,pan,'lowpass',7800,-3);
    const tires=layer(shade,690,.87);
    const electric=layer(shade,900,31);
    let current,source,motor;
    function release(immediate=false){
      const t=ctx.currentTime;
      if(source){
        // The slot can be reassigned on this same tick. The outgoing
        // source needs its own fade to avoid inheriting the next gain.
        const old=source,level=motor;
        smooth(level.gain,0,t,.009);
        old.stop(t+(immediate?0:.07));
        old.onended=()=>{old.disconnect();level.disconnect();};
        source=null;
      }
      tires(0,690,.017);electric(0,900,.015);
      if(immediate){
        tires.reset();electric.reset();
      }
      current=null;
    }
    function update(d,pos,range){
      const t=ctx.currentTime,p=trafficProfile(d);
      const speed=Math.abs(d.speed),load=clamp(.19+(d.acceleration??0)*.21);
      const fade=clamp((range-pos.range)/12);
      if(d!==current){
        current=d;
        if(p.cylinders){
          if(!buffers.has(p))buffers.set(p,trafficBuffer(ctx,p));
          source=ctx.createBufferSource();
          source.buffer=buffers.get(p);source.loop=true;
          motor=gain(ctx,shade);
          source.connect(motor);
          source.start(t,Math.random()*source.buffer.duration);
        }
      }
      smooth(pan.positionX,pos.x,t,.018);
      smooth(pan.positionY,pos.y,t,.018);
      smooth(pan.positionZ,pos.z,t,.018);
      const facing=clamp(.5-.5*pos.z/pos.range);
      smooth(shade.frequency,(2700+5800*facing)/(1+.026*pos.range),t,.031);
      if(source){
        // The traffic planner exposes velocity and acceleration, no gearbox.
        const rpm=p.idle+(p.cruise-p.idle)*Math.sqrt(speed/92)+p.cruise*load*.53;
        smooth(source.playbackRate,rpm/referenceRPM*pos.doppler,t,.024);
        smooth(motor.gain,p.volume*fade*(.65+.8*load),t,.023);
      }else{
        electric(fade*p.volume*clamp(speed/35)*(.44+load),(410+speed*13)*pos.doppler,.029);
      }
      tires(fade*(.14*clamp(speed/95)+.28*clamp(pos.relative/54)),(410+speed*4.2)*pos.doppler,.023);
    }
    return {get car(){return current},update,release};
  }
  function reset(){
    for(const v of pool)v.release(true);
  }
  function update(traffic,motion,quality){
    const count=quality==='Low'?2:quality==='High'?6:4;
    const radius=quality==='Low'?36:quality==='High'?72:52;
    const near=[];
    for(const {userData:d} of traffic){
      if(d.active===false||Math.abs(d.ahead)>=radius)continue;
      const pos=spatial(d,motion);
      if(pos.range<radius)near.push({d,pos,rank:pos.range-(pool.some(v=>v.car===d)?3:0)});
    }
    near.sort((a,b)=>a.rank-b.rank);
    if(near.length>count)near.length=count;
    for(const v of pool)if(v.car&&!near.some(item=>item.d===v.car))v.release();
    for(const {d,pos} of near){
      let v=pool.find(v=>v.car===d)??pool.find(v=>!v.car);
      if(!v){v=slot();pool.push(v);}
      v.update(d,pos,radius);
    }
    return near.length;
  }
  return {update,reset};
}
