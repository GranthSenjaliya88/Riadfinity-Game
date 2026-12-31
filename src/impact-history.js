import {STEP_SECONDS as tick} from './dynamics.js';
import {distance,polygon} from './collider.js';
import {railOnLayer,sections} from './barriers.js';
import {STEP} from './route.js';

// World X is right and world Z increases down the highway. Contacts are
// calculated in a tangent frame at the uncorrected end of the substep.
export function worldContact(hit,path,s){
  const origin=hit.origin??s,yaw=hit.frameYaw??path.yaw(origin);
  const c=Math.cos(yaw),sn=Math.sin(yaw);
  function rotate(p){
    return {x:c*p.x-sn*p.z,z:sn*p.x+c*p.z};
  }
  function world(p){
    const v=rotate(p);
    return {x:path.x(origin)+v.x,z:origin+v.z,h:(p.h??0)-yaw};
  }
  return {point:world(hit.point),normal:rotate(hit.normal),player:world(hit.p),other:world(hit.q)};
}

function pose(path,s,lane,yaw,shape,slot){
  return {x:path.x(s)+lane,z:s,h:-yaw,shape,slot};
}
function sampleFleet(traffic,path,s){
  const cars=[];
  for(const [slot,obj] of traffic.traffic.entries()){
    const d=obj.userData;
    if(d.active&&d.collider)
      cars.push(pose(path,s+d.ahead,d.lane,d.yaw+path.yaw(s+d.ahead),d.collider,slot));
  }
  const event=traffic.event;
  if(event?.collider&&!event.hit)
    cars.push(pose(path,event.at,event.lane,path.yaw(event.at),event.collider,-1));
  return cars;
}

const count=Math.round(3/tick)+1;
export function impactHistory(){
  const ring=new Array(count);
  let last,clip;
  function reset(){
    last=clip=null;ring.fill(null);
  }
  function sample(step,m,path,traffic){
    if(step!==last+1)ring.fill(null);
    last=step;
    const player=pose(path,m.s,m.lane,m.roadYaw+m.yaw,m.profile.collider);
    const cars=sampleFleet(traffic,path,m.s);
    const frame={time:step*tick,player,cars,ramp:m.onRamp};
    // Contact stay never overwrites the approach. Preserve an independent
    // snapshot for inspection even once the rolling buffer wraps.
    const hit=m.contactEvents.filter(e=>e.state==='enter').sort((a,b)=>a.time-b.time)[0];
    if(hit){
      const {point,normal,player:at,other}=worldContact(hit,path,m.s);
      const time=hit.at??(step-1+hit.time)*tick;
      const frames=[];
      for(let i=step-count;i<step;i++){
        const f=ring[(i+count)%count];
        if(f&&f.time<time)frames.push(f);
      }
      if(hit.slot===-1&&traffic.event?.collider)
        cars.push(pose(path,traffic.event.at,traffic.event.lane,path.yaw(traffic.event.at),traffic.event.collider,-1));
      const target=cars.find(c=>c.slot===hit.slot);
      frames.push({...frame,time,player:{...player,...at},gap:0,
        cars:cars.map(c=>c===target?{...c,...other}:c)});
      clip={path,frames,point,normal,time,start:Math.max(time-3,frames[0].time),
        kind:hit.kind,slot:hit.slot,id:hit.id,speed:hit.closing*3.6,depth:hit.depth};
    }
    ring[step%count]=frame;
  }
  return {reset,sample,get clip(){return clip}};
}

export function replayFrame(clip,t){
  const {frames,time,path}=clip;
  if(t>=time)return frames.at(-1);
  const i=Math.max(0,Math.min(frames.length-2,Math.floor((t-frames[0].time)/tick)));
  const a=frames[i],b=frames[i+1];
  const ratio=Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time)));
  function interpolate(p,q){
    if(!q||q.shape!==p.shape||Math.abs(p.z-q.z)>10)return p;
    return {...p,x:p.x+(q.x-p.x)*ratio,z:p.z+(q.z-p.z)*ratio,h:p.h+(q.h-p.h)*ratio};
  }
  const player=interpolate(a.player,b.player);
  const map=new Map(b.cars.map(c=>[c.slot,c]));
  const cars=a.cars.filter(c=>c.slot===clip.slot||Math.abs(player.z-c.z)<18)
    .map(c=>interpolate(c,map.get(c.slot)));
  const poly=polygon(player.shape,player);
  let gap=Infinity;
  if(clip.kind==='rail'){
    const s=Math.floor(player.z/STEP)*STEP;
    for(let z=s-8;z<=s+8;z+=STEP)for(const r of sections(path,z)){
      if(r.id!==clip.id||!railOnLayer(r,a.ramp))continue;
      gap=Math.min(gap,distance(poly,polygon(r.shape,{x:r.x0,z,h:0})));
    }
  }else{
    const target=cars.find(c=>c.slot===clip.slot);
    if(target)gap=distance(poly,polygon(target.shape,target));
  }
  return {player,cars,gap,time:t,ramp:a.ramp};
}
