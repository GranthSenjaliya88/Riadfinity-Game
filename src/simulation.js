import {Quaternion} from 'three';
import {STEP_SECONDS as tick,clamp} from './dynamics.js';
import {createDriving} from './driving.js';
import {lerp} from './route.js';
import {drivingRoad,junction,rampFrame} from './interchange.js';

// Copy only the changing pose, including unwrapped wheel angles. Rendering
// never writes back to physics, even on frames shorter than a single tick.
function pose(){
  return {chassis:new Quaternion(),sprung:new Quaternion(),body:{},wheels:Array.from({length:4},()=>({}))};
}
function blend(out,a,b,t){
  for(const key of ['s','lane','yaw','steer','speed','lift','grade','roadYaw'])out[key]=lerp(a[key],b[key],t);
  out.chassis.slerpQuaternions(a.chassis,b.chassis,t);
  out.sprung.slerpQuaternions(a.sprung,b.sprung,t);
  for(const key of ['ax','ay','u','v','yawRate','roadSpeed'])out[key]=lerp(a[key],b[key],t);
  out.onRamp=b.onRamp;
  for(const key of ['heave','pitch','roll'])out.body[key]=lerp(a.body[key],b.body[key],t);
  for(let i=0;i<4;i++){
    const w=out.wheels[i],p=a.wheels[i],q=b.wheels[i];
    w.road=lerp(p.road,q.road,t);
    w.spin=lerp(p.spin,q.spin,t);
    w.angle=lerp(p.angle,q.angle,t);
    w.radius=q.radius;
  }
  out.braking=b.braking;
  out.profile=b.profile;
  out.rpm=lerp(a.rpm,b.rpm,t);
  out.throttle=lerp(a.throttle,b.throttle,t);
  out.gear=b.gear;
  out.reverse=b.reverse;
  return out;
}

export function createSimulation(world,vehicle,weather,traffic,tune,options,recorder){
  const driver=createDriving(vehicle.physics),previous=pose(),display=pose();
  let current,remainder,initial,blink,side,startS,startLane,ticks,syncContact;
  function reset(speed,s=0,lane=0){
    startS=s;startLane=lane;
    ticks=0;syncContact=false;recorder?.reset();
    driver.reset(vehicle.geometry,speed);
    remainder=blink=side=0;current=null;initial=speed;previous.s=undefined;
  }
  function advance(dt,keys){
    const path=world.route;
    let result=null,impact=0,feedback=null,strike=false,elapsed=0,collision,wall=0,scrape=0;
    const contactEvents=[];
    remainder+=clamp(dt,0,.1);
    while(remainder+1e-10>=tick){
      remainder-=tick;
      elapsed+=tick;
      if(current)blend(previous,current,current,1);
      const s=current?.s??startS,speed=current?.speed??initial,lane=current?.lane??startLane;
      const control=weather.step(tick,s,speed,keys.steer);
      strike||=weather.value.strike;
      const road=drivingRoad(path,s,lane,current);
      const frame=road.frame;
      road.path=path;
      current=driver.step(tick,speed,lane-(road.offset??0),keys,control,tune,options,
        frame?.pitch??path.pitch(s),s,frame?.curvature??path.curvature(s),road);
      current.previousLane=lane;
      current.debugColliders=options.debugColliders;
      current.travel/=frame?.scale??1;
      current.s=s+current.travel;
      current.ramp=road.ramp;
      current.crossover=!!road.crossover;
      current.returning=!!road.returning;
      current.onRamp=!!road.onRamp;
      current.lift=0;
      if(frame){
        const next=junction(path,current.s);
        current.lane+=next.offset;
        current.lift=next.y-path.y(current.s)-.04;
        const pose=rampFrame(path,current.s,next);
        current.roadYaw=pose.yaw;
        current.grade=pose.pitch;
      }else{
        current.roadYaw=path.yaw(current.s);
        current.grade=path.pitch(current.s);
      }
      const requested=Math.abs(keys.steer)>.55?Math.sign(keys.steer):0;
      if(requested!==side){side=requested;blink=0;}
      blink+=tick;
      result=traffic.step(tick,current.s,current.speed,current.lane,weather.severity,current);
      if(result){
        current.mergeBusy=result.mergeBusy;
        if(result.kick||result.spin||result.speed!==current.speed){
          const kick=result.kick||0,spin=result.spin||0;
          driver.impulse(kick,spin);
          current.u=result.speed/3.6;current.v+=kick;current.yawRate+=spin;
          const v=current.vectors;
          v.velocity.copy(v.forward).multiplyScalar(current.u).addScaledVector(v.right,current.v);
          v.velocity.y=current.body.rise;
          v.momentum.copy(v.velocity).multiplyScalar(current.profile.mass);
          v.angular.y=-current.yawRate;
          current.lateral=v.velocity.x;current.roadSpeed=-v.velocity.z;
        }
        current.speed=result.speed;current.lane=result.lane;
        if(result.feedback&&result.impact>=impact)feedback=result.feedback;
        impact=Math.max(impact,result.impact);
      }
      if(current.collision?.magnitude>(collision?.magnitude??0))collision=current.collision;
      // Effects are presented immediately. Never show the pre-contact pose
      // of either participant on an entry tick, even at >120 render Hz.
      syncContact=current.contactEvents.some(e=>e.state==='enter');
      ticks++;
      for(const hit of current.contactEvents)if(hit.point){
        hit.at=(ticks-1+hit.time)*tick;
        hit.origin??=current.s;
      }
      if(current.debugColliders)recorder?.sample(ticks,current,path,traffic);
      scrape=Math.max(scrape,current.scrape);
      contactEvents.push(...current.contactEvents);
      wall=Math.max(wall,current.wall);
      if(previous.s===undefined)blend(previous,current,current,1);
      if(traffic.stats?.health<=0)break;
    }
    if(!current)return;
    const alpha=syncContact?1:clamp(remainder/tick,0,1);
    current.wall=wall;
    if(elapsed){
      current.contactEvents=contactEvents;
      current.scrape=scrape;
    }
    if(collision)current.collision=collision;
    if(result){result.impact=impact;result.feedback=feedback;}
    weather.value.strike=strike;
    blend(display,previous,current,alpha);
    display.signal=blink%.74<.38?side:0;
    return {motion:current,render:display,alpha,result,elapsed};
  }
  return {reset,advance};
}
