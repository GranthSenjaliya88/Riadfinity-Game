import {Vector3,Quaternion,Euler} from 'three';
import {solveRails} from './barriers.js';
import {STEP_SECONDS,ackermann,clamp,corners,damp,spec,suspension,tire,transmission} from './dynamics.js';

// Inputs/outputs retain the game's km/h HUD units. Integration uses body
// velocities u (forward), v (right) and yaw rate r in metres, seconds, radians.
export function createDriving(config={}){
  const car={...spec,...config};
  let wheels,state,v,r,heading,ax,ay,angle,reverseWait,railContacts;
  function reset(geometry={},speed=0){
    car.collider=geometry.collider??config.collider;
    if(car.gears){
      for(const key of ['halfWidth','halfLength'])if(geometry[key])car[key]=geometry[key];
    }else Object.assign(car,geometry);
    wheels=corners(car);
    v=r=heading=ax=ay=angle=reverseWait=0;
    railContacts=new Map();
    state={throttle:0,brake:0,reverse:speed<0,rpm:car.idle??820,boost:0,shift:0,gear:1};
    for(let i=0;i<(car.gears?.length??6);i++){
      transmission(state,speed/3.6,car.rearRadius,car.shiftTime??.2,car);
    }
    state.shift=0;
  }
  reset();
  function impulse(sideVelocity,yawRate){
    v+=sideVelocity;
    r+=yawRate;
  }
  function tick(dt,speed,lane,keys,control,tune,options,pitch,s,curvature,road){
    let u=speed/3.6;
    const pace=Math.abs(u),sign=u<0?-1:1;
    const gas=Number(keys.gas||0),brake=Number(keys.brake||0),park=!!keys.handbrake;
    if(!brake||gas||pace>.01||park)reverseWait=0;
    else reverseWait+=dt;
    if(!state.reverse&&!gas&&brake&&reverseWait>.38){state.reverse=true;state.brake=0;}
    if(gas&&state.reverse&&u>=-.01){state.reverse=false;state.brake=0;}
    const stopping=state.reverse?gas:brake;
    const pedal=stopping||park?0:state.reverse?brake:gas;
    const cruise=options.auto&&!gas&&!brake&&!park&&!state.reverse;
    const grip=(car.grip??1.04)*(control.grip??1)*(1+(tune.turn-1)*.38);
    const sensitivity=options.sensitivity/100*tune.turn;
    const input=clamp(control.steer*sensitivity,-1,1);
    const L=car.wheelbase;
    // The rack has no lane, road curvature or heading target. At speed the
    // driver retains enough steering authority to exceed the tire limit.
    const lock=Math.atan(L/(L/Math.tan((car.lock??35)*Math.PI/180)+car.frontTrack*.5));
    const maxAngle=Math.min(lock,Math.atan(L*10.8/(pace*pace+12))+.013);
    const target=clamp(input*maxAngle*(car.steerGain??1)*14/(car.steeringRatio??14),-lock,lock);
    const response=car.response??10;
    const rackRate=input?response*.77:response*1.12;
    angle=damp(angle,target,rackRate*(control.response??1),dt);
    if(Math.abs(angle)<1e-7)angle=0;

    state.throttle=damp(state.throttle,pedal,pedal?6.8:17,dt);
    state.brake=damp(state.brake,stopping,stopping?14:12,dt);
    const torqueForce=transmission(state,u,car.frontDrive===1?car.frontRadius:car.rearRadius,dt,car);
    const top=(car.top??240)+tune.top-240;
    const limit=(state.reverse?24:top)/3.6;
    // Higher top-speed packages reduce aero drag as well as raising the
    // governor. Otherwise the last upgrade hits the stock power ceiling.
    const air=(car.dragCoefficient ? .5*1.225*car.dragCoefficient*car.frontalArea : .396)*((car.top??240)/Math.max(car.top??240,top))**2;
    const co=Math.cos(heading),si=Math.sin(heading),wind=control.crosswind??0;
    const airU=u-wind*si,airV=v-wind*co,airSpeed=Math.hypot(airU,airV);
    const slope=car.mass*9.81*Math.sin(pitch);
    const grade=slope*co;
    const downforce=(car.downforce??0)*airSpeed**2;
    const body=suspension(wheels,car,ax,ay,s,lane,dt,road?.contact,heading,pitch,control.material,downforce);
    const normal=wheels.reduce((sum,w)=>sum+w.load,0);
    const rolling=(car.rolling??.012)*normal;
    const drag=air*airSpeed*airU;
    const lift=(1-state.throttle)*clamp(pace/2,0,1)*(145+.057*state.rpm)*car.mass/1450;
    let thrust=torqueForce*state.throttle*(state.reverse?-.54:1)*tune.gas/30*control.throttle;
    let service=state.brake*(car.brakeTorque?car.brakeTorque*2/(car.frontRadius+car.rearRadius):car.mass*12.5)*tune.brake/55*control.braking;
    if(cruise){
      // Give heavy vehicles more cornering reserve on a slick flyover.
      const onApproach=road?.onRamp||(road?.ramp?.side===1&&lane>5.55);
      const safePace=onApproach&&car.gears?Math.sqrt((car.mass>8000?3.15:6.65)*grip/.012):75/3.6;
      const cruisingSpeed=road?.yieldToTraffic?0:Math.min(75/3.6,safePace);
      const force=car.mass*clamp((cruisingSpeed-u)*1.35,road?.yieldToTraffic?-4.8:-1.7,2.5)+drag+rolling+grade+lift;
      thrust=clamp(force,0,torqueForce);
      service=onApproach||road?.yieldToTraffic?Math.max(0,-force):0;
    }
    if(stopping||park)thrust=0;
    thrust*=clamp((limit-pace)*1.4,0,1);
    const engine=new Vector3(),brakes=new Vector3(),cornering=new Vector3(),support=new Vector3();
    let front=car.frontDrive??.38;
    if(car.gears&&front>0&&front<1){
      const loaded=(wheels[0].load+wheels[1].load)/(car.mass*9.81);
      front+=.85*(clamp(loaded,.12,.55)-front);
    }
    const bias=car.brakeBias??.67;
    let fx=0,fy=0,moment=0,slip=0,abs=false,tcs=false;
    for(const w of wheels){
      w.angle=w.front?ackermann(angle,L,car.frontTrack,w.side):0;
      support.addScaledVector(w.normal,w.load);
      tire(w,u,v,r,grip,thrust*(w.front?front:1-front)/2,service*(w.front?bias:1-bias)/2,
        park,dt,tune.brake/55,car.gears?car:undefined);
      const axis=service>0||park?brakes:engine;
      axis.x+=w.longitudinal*Math.sin(w.angle);axis.z-=w.longitudinal*Math.cos(w.angle);
      cornering.x+=w.lateral*Math.cos(w.angle);cornering.z+=w.lateral*Math.sin(w.angle);
      fx+=w.fx;fy+=w.fy;moment+=w.arm*w.fy-w.x*w.fx;
      slip=Math.max(slip,Math.abs(w.slip),Math.abs(w.slipAngle));
      abs||=w.abs;tcs||=w.tcs;
    }
    // Resolve the two body axes before rotating the velocity into the new
    // frame. Pure yaw must preserve world momentum even during a slide.
    const resistance=Math.min((rolling+Math.min(lift,grip*normal))/car.mass,pace/dt);
    ax=(fx-grade-drag)/car.mass-Math.sign(u)*resistance;
    ay=(fy+slope*si-air*airSpeed*airV)/car.mass;
    const loaded=normal>0;
    // Yaw damping follows the rack and body slip only. Never use heading
    // or a position target. Reduce the correction while the rear is sliding.
    const maxRate=grip*9.81/Math.max(3,pace);
    const request=clamp(u*Math.tan(angle)/L,-maxRate,maxRate);
    const error=request-r+sign*2.4*Math.atan2(v,Math.max(6,pace));
    const balance=loaded&&!park?car.inertia*clamp(error*3.8,-1.22,1.22)*
      (car.stability??1)*clamp(pace/24,0,1)*wheels[2].gripRecovery:0;
    r+=(moment+balance)/car.inertia*dt;
    const next=u+dt*ax;
    v+=dt*ay;
    // Only use the low-speed rolling constraint under firm ground contact.
    if(loaded&&!park&&Math.abs(v)<.7&&pace<2.8&&wheels.every(w=>w.contact)){
      const blend=clamp((2.8-pace)/1.4,0,1);
      const rate=u*Math.tan(angle)/L;
      r+=blend*(rate-r);
      v+=blend*(rate*L*car.frontWeight-v);
    }
    const yawStep=r*dt,cos=Math.cos(yawStep),sin=Math.sin(yawStep);
    u=next*cos+v*sin;
    v=v*cos-next*sin;
    if(loaded&&((pace<.3&&stopping)||(speed*u<0&&(!pedal||stopping||park)&&pace<.35)
      ||(pace<.012&&!cruise&&!pedal&&(park||Math.abs(grade)<rolling))))u=0;
    if(!u&&loaded&&Math.abs(v)<.04&&Math.abs(r)<.035){v=r=0;}
    const along=u*Math.cos(heading+yawStep)-v*Math.sin(heading+yawStep);
    let travel=along*dt;
    const previousYaw=-heading;
    heading+=yawStep-curvature*travel;
    const c=Math.cos(heading),sn=Math.sin(heading);
    let lateral=u*sn+v*c,roadSpeed=u*c-v*sn;
    const velocity2D={mass:car.mass,inertia:car.inertia,x:lateral,z:roadSpeed,yaw:r};
    const rails=solveRails(car,road,s,travel,lane,lane+lateral*dt,-previousYaw,heading,
      velocity2D,railContacts,options.debugColliders);
    railContacts=rails.touching;
    const {wall,collision,contactEvents,scrape,gap}=rails;
    lane=rails.next;travel=rails.travel;
    if(railContacts.size){
      lateral=velocity2D.x;roadSpeed=velocity2D.z;r=velocity2D.yaw;
      u=roadSpeed*c+lateral*sn;v=lateral*c-roadSpeed*sn;
    }
    const chassis=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-heading);
    const sprung=new Quaternion().setFromEuler(new Euler(body.pitch,0,body.roll,'YXZ'));
    const orientation=chassis.clone().multiply(sprung);
    const forward=new Vector3(sn,0,-c),rightAxis=new Vector3(c,0,sn);
    const velocity=new Vector3(lateral,body.rise,-roadSpeed);
    engine.applyQuaternion(chassis);brakes.applyQuaternion(chassis);cornering.applyQuaternion(chassis);
    const vectors={forward,right:rightAxis,up:new Vector3(0,1,0),velocity,
      momentum:velocity.clone().multiplyScalar(car.mass),
      angular:new Vector3(body.pitchRate,-r,body.rollRate),
      acceleration:forward.clone().multiplyScalar(ax).addScaledVector(rightAxis,ay),
      engine,brakes,cornering,support,impulse:new Vector3(collision?.x??0,0,-(collision?.z??0))};
    return {speed:u*3.6,lane,lateral,travel,yaw:-heading,yawRate:r,angle,profile:car,
      u,v,roadSpeed,orientation,chassis,sprung,vectors,collision,previousYaw,contactEvents,scrape,gap,
      steer:u?angle/maxAngle:0,wheels,body,grip,roadGrip:1.04*(control.grip??1),ax,ay,slip,abs,tcs,wall,
      braking:!!stopping||park||service>900,...state,
      throttle:cruise?clamp(thrust/Math.max(1,torqueForce),0,1):state.throttle};
  }
  function step(dt,speed,lane,keys,control,tune,options,pitch=0,s=0,curvature=0,road){
    const count=Math.max(1,Math.ceil(dt/STEP_SECONDS));
    let motion,travel=0,wall=0;
    for(let i=0;i<count;i++){
      motion=tick(dt/count,speed,lane,keys,control,tune,options,pitch,s+travel,curvature,road);
      speed=motion.speed;lane=motion.lane;
      wall=Math.max(wall,motion.wall);
      travel+=motion.travel;
    }
    motion.travel=travel;motion.wall=wall;
    return motion;
  }
  return {reset,step,impulse};
}
