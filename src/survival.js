import {DIVIDE} from './pavement.js';
import {shapeOf,sweep,tangent,NEAR} from './collider.js';
import {record,respond} from './contact.js';
import {createMotorists} from './motorists.js';
import {clamp,spec} from './dynamics.js';
import {random,smoothstep,lerp} from './route.js';

export const models=[
  ['Compact',1.72,3.7,1.49],['Sedan',1.83,4.65,1.45],
  ['SUV',1.94,4.85,1.82],['Van',2,5.5,2.36],
  ['Truck',2.38,8.5,3.45],['Bus',2.44,10.6,3.18],
  ['Pickup',1.95,5.3,1.82],['Taxi',1.75,4.7,1.73],['Muscle car',1.93,4.9,1.31]
];
// Shared mesh pool. Empty entries wait for a safe spawn beyond the horizon.
export const fleetTypes=Array.from({length:40},(_,i)=>[0,6,1,7,2,8,3,0,4,1,5,2,1,8,0,2,3,4,4,1][i%20]);
export const fallbackTypes=[0,1,2,3,4,5,2,1,1];
export const hazards=[
  ['Fallen rocks',2.9,3],['Roadworks',3,2],['Flooding',3.15,9],
  ['Breakdown',1.83,4.65],['Fallen tree',3.16,1.35]
];

export function createRun(seed,cars,road,obstacles){
  const rng=random(seed^0x847245),events=random(seed^0xab3932);
  const stats={health:100,score:0,coins:0,max:65,passes:0,near:0,bonus:0};
  let side=events()<.5?-1:1;
  function event(at){
    const type=Math.floor(events()*hazards.length);
    const lane=events()<.5?0:-side*3.6;
    const [name,width,length]=hazards[type];
    return {at,type,name,lane,width,length,safe:3.6*side,flow:lane===0?-side*3.6:0,hit:false};
  }
  let previous=null,next=event(430+events()*140);
  function advanceEvent(){
    previous=next;
    side=events()<.5?-1:1;
    next=event(previous.at+lerp(1040,785,difficulty(previous.at))+events()*165);
  }
  function difficulty(s){return smoothstep(s,0,12000);}
  const drivers=createMotorists(cars.filter(d=>!d.oncoming),rng);
  const returning=cars.filter(d=>d.oncoming);
  const hidden={safe:Infinity,at:Infinity,ahead:Infinity,lane:Infinity,length:0,hit:true};
  const reverseRoad=road&&{pitch:s=>-road.pitch(-s),curvature:s=>-road.curvature(-s)};
  const reverseCars=returning.map(d=>({type:d.type,width:d.width,length:d.length,axles:d.axles,view:d}));
  const opposing=createMotorists(reverseCars,random(seed^0x51ef),true);
  opposing.init(hidden);
  drivers.init(next);
  let highWater=0;
  function step(dt,s,speed,oldLane,lane,bounds,severity,motion={}){
    const delta=motion.travel??speed*dt/3.6;
    if(s-next.at>34)advanceEvent();
    let feedback=null,impact=0,kick=0,spin=0,mergeBusy=false;
    stats.max=Math.max(stats.max,speed);
    function hit(relative,object){
      const damage=object===2?16:Math.min(100,Math.round(7+Math.pow(Math.max(relative,0)/105,1.65)*93));
      impact=Math.max(impact,damage);
      stats.health=Math.max(0,stats.health-damage);
      feedback='Impact  −'+damage+' HP';
    }
    if(motion.wall>0)hit(motion.wall*5,-1);
    next.ahead=next.at-s;
    const separated=motion.onRamp;
    const merging=motion.ramp?.side===-1&&motion.ramp.dist>=82&&(separated||lane< -5.4);
    const roadSpeed=(motion.roadSpeed??speed/3.6)*3.6;
    const lateral=motion.lateral??0;
    const active=drivers.update(dt,s,delta,roadSpeed,lane,bounds,severity,next,road,motion.roadGrip,separated,merging,lateral);
    if(returning.length){
      const reverse=opposing.update(dt,-s,-delta,-roadSpeed,-DIVIDE-lane,bounds,severity,hidden,reverseRoad,
        motion.roadGrip,separated,false,-lateral);
      for(const d of returning)d.active=false;
      for(const car of reverse){
        const d=car.view;
        Object.assign(d,{active:true,ahead:-car.ahead,prevAhead:-car.prevAhead,
          lane:-DIVIDE-car.lane,prevLane:-DIVIDE-car.prevLane,to:-DIVIDE-car.to,
          speed:car.speed,mass:car.mass,braking:car.braking,contacts:car.contacts,body:car.body,
          yaw:car.yaw+Math.PI,prevYaw:car.prevYaw+Math.PI,lateral:-car.lateral,signal:car.signal,
          crashed:car.crashed,driver:car});
        active.push(d);
      }
    }
    const mass=motion.profile?.mass??spec.mass;
    const a={mass,inertia:motion.profile?.inertia??spec.inertia,x:lateral,z:roadSpeed/3.6,yaw:motion.yawRate??0};
    const frame=tangent(road,s);
    const p0=frame.at(s-delta,motion.previousLane??oldLane,motion.previousYaw??motion.yaw??0);
    const p1=frame.at(s,lane,motion.yaw??0);
    const player=shapeOf(bounds);
    const range=motion.debugColliders?16:NEAR;
    function test(d){
      if(separated)return null;
      // Broad phase only. Include both endpoints, also for fast reverse travel.
      const radius=player.radius+shapeOf(d).radius+range;
      if(Math.min(d.prevAhead,d.ahead)>radius||Math.max(d.prevAhead,d.ahead)<-radius)return null;
      const q0=frame.at(s-delta+d.prevAhead,d.prevLane,d.prevYaw);
      const q1=frame.at(s+d.ahead,d.lane,d.yaw);
      if(Math.min(q0.x-p0.x,q1.x-p1.x)>radius||Math.max(q0.x-p0.x,q1.x-p1.x)<-radius)return null;
      const result=sweep(player,p0,p1,d.collider,q0,q1,range);
      if(motion.debugColliders)motion.vehicleGap=Math.min(motion.vehicleGap??Infinity,result.gap);
      return result;
    }
    if(!next.hit&&Math.abs(next.ahead)<player.radius+next.length+Math.abs(delta)+range){
      next.prevAhead=next.ahead+delta;next.prevLane=next.lane;
      next.collider=obstacles?.[next.type]?.collider??shapeOf(next);
      let contact=test(next);
      if(contact?.touch){
        // A reset inside a stationary obstacle has no recorded entry face.
        // Trace backwards along actual travel only after confirming overlap.
        if(contact.time===0&&contact.depth>Math.abs(delta)&&delta!==0){
          const start={...p0,z:p0.z-Math.sign(delta)*(player.radius+next.collider.radius)*2};
          const face=sweep(player,start,p1,next.collider,contact.q,contact.q);
          if(face.touch)contact=face;
        }
        next.hit=true;
        const other={mass:[720,380,220,1550,640][next.type],inertia:1100,x:0,z:0,yaw:0};
        const j=respond(a,other,contact,false,'obstacle');
        j.slot=-1;
        if(j.hard)hit(j.closing*3.6,next.type);
        record(motion,j);
      }
    }
    for(const d of active){
      const target=d.driver??d,dir=d.oncoming?-1:1;
      if(!d.oncoming&&merging&&(d.lane< -1.8||d.to===-3.6)){
        const clearance=bounds.halfLength+d.length/2+2;
        const closing=(speed-d.speed)/3.6;
        if(d.ahead> -clearance+Math.min(0,closing)&&d.ahead<clearance+Math.max(0,closing))
          mergeBusy=true;
      }
      const contact=test(d);
      d.gap=contact?.gap??Infinity;
      if(contact?.touch){
        const b={mass:d.mass,inertia:d.mass*(d.length**2+d.width**2)/12,x:d.lateral??0,
          z:dir*d.speed/3.6,yaw:target.yawVelocity??0};
        const j=respond(a,b,contact,target.contact,'vehicle');
        if(motion.debugColliders)j.slot=cars.indexOf(d);
        record(motion,j);
        if(j.hard)hit(j.closing*3.6,-1);
        target.speed=Math.max(0,b.z*dir*3.6);
        target.impactV=b.x*dir;
        target.yawVelocity=b.yaw;
        // Only correct actual overlap, along the SAT normal. Forward
        // coordinates are relative to the player, so their difference takes
        // the entire longitudinal correction without moving the world clock.
        const {normal:n,depth}=contact;
        const fraction=d.mass/(mass+d.mass);
        const dx=n.x*depth/frame.c;
        lane+=dx*fraction;
        p1.x+=dx*fraction*frame.c;p1.z-=dx*fraction*frame.sn;
        target.lane-=dir*dx*(1-fraction);
        target.ahead-=dir*depth*(n.z*frame.c+n.x*frame.sn);
        if(target.signal){
          target.signal=0;
          target.from=target.to=clamp(Math.round(target.lane/3.6)*3.6,-3.6,3.6);
          target.wait=1;
        }
        if(d.oncoming){
          d.lane=-DIVIDE-target.lane;d.ahead=-target.ahead;d.speed=target.speed;
        }
        target.crashed=target.passed=target.contact=true;
        continue;
      }
      if(target.contact){
        target.contact=false;
        record(motion,{kind:'vehicle',state:'exit'});
      }
      // Residual impact rotation is not a signalled lane change. This flag
      // never gates damage, collision detection or a new contact.
      if(target.crashed&&Math.abs(target.impactYaw)<.005&&Math.abs(target.impactV)<.02&&
        Math.abs(target.yaw)<.01)target.crashed=false;
      if(separated||d.oncoming||d.passed)continue;
      d.clearance=Math.min(d.clearance,d.gap);
      const length=player.radius+d.collider.radius;
      if(d.prevAhead>=-length&&d.ahead< -length){
        d.passed=true;
        if(s<highWater-.01||speed<=0)continue;
        const close=d.clearance>0&&d.clearance<NEAR;
        stats.passes++;
        if(close)stats.near++;
        stats.bonus+=close?175:50;
        stats.coins+=close?4:1;
        if(!impact)feedback=close?'Near miss  +175':'Overtake  +50';
      }
    }
    const c=Math.cos(motion.yaw??0),sn=-Math.sin(motion.yaw??0);
    const dx=a.x-lateral,dz=a.z-roadSpeed/3.6;
    speed+=(dz*c+dx*sn)*3.6;
    kick=dx*c-dz*sn;
    spin=a.yaw-(motion.yawRate??0);
    highWater=Math.max(highWater,s);
    stats.score=Math.floor(highWater)+stats.bonus;
    return {feedback,impact,event:next,speed,lane,kick,spin,mergeBusy,count:active.length};
  }
  return {stats,step,get event(){return next}};
}
