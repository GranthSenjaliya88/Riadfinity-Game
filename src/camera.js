import {perlin} from './pavement.js';
import { Vector3, Quaternion, Euler, MathUtils } from 'three';

const upAxis=new Vector3(0,1,0);
const { clamp, damp, smoothstep, lerp } = MathUtils;
// Positions are in metres relative to the player. Forward is local -Z.
const shots = [
  { name:'Chase', y:2.65, z:6.85, pitch:-.19, fov:51, travel:.7, vibration:1 },
  { name:'Cockpit', x:-.367, y:.997, z:-.055, pitch:-.065, fov:68, travel:.022, vibration:.36 },
  { name:'Hood', y:.94, z:-1.39, pitch:-.075, fov:61, travel:.09, vibration:.62 },
  // Keep the line to a nearby traffic car above the 1.15 m roof even
  // at minimum height with the longer portrait boom.
  { name:'Low rear', y:1.94, z:5.65, pitch:-.125, fov:58, travel:.17, vibration:.88 },
  { name:"Cinematic", y:1.69, z:6.55, pitch:-.092, fov:43, travel:.28, vibration:.6 },
  { name:"Bumper", y:.52, z:-2.31, pitch:-.035, fov:69, travel:.105, vibration:.78 }
];

const gtrCockpit={...shots[1],x:-.36,y:1.155,z:.115,pitch:-.145,fov:73};

export function createCameraRig(camera, player, traffic, settings) {
  const offset = new Vector3(), last = new Vector3(), right = new Vector3();
  const rotation = new Quaternion(), angles = new Euler(0,0,0,'YXZ');
  const tracking = new Quaternion();
  const local = new Vector3(), inverse = new Quaternion();
  let phase=0,intensity=0,meanHeave=0;
  let active=0, requested=0, fade=0, clock=0, previousSpeed=0;
  let impact=0,follow=0;
  const lateralSpring={},surgeSpring={},yawSpring={};
  function spring(state,target,frequency,dt,cut){
    if(cut||state.x===undefined){state.x=target;state.v=0}
    const d=state.x-target,q=state.v+frequency*d,e=Math.exp(-frequency*dt);
    state.x=target+(d+q*dt)*e;
    state.v=(state.v-frequency*q*dt)*e;
    return state.x;
  }
  let bank=0, surge=0, lag=0, lift=0, windows, cabin, heightSetting=0;
  camera.near=.035;

  function next() {
    requested=(requested+1)%shots.length;
    if (!windows && requested===1) requested=2;
  }

  function update(dt,speed,steer,cut=false,hit=0,heave=0,motion) {
    impact=cut||settings.reducedMotion?0:Math.max(hit/100,impact*Math.exp(-dt*8));
    const heading=player.userData.yaw??0;
    const slip=motion?Math.atan2(motion.v*Math.sign(motion.u),Math.max(4,Math.abs(motion.u))):0;
    const aim=heading-clamp(slip*.45,-.35,.35);
    follow=spring(yawSpring,aim,12,dt,cut||settings.reducedMotion);
    const pace=settings.reducedMotion?0:clamp(speed/220,0,1);
    // Switch mounts only under full cover. An interpolated path crosses the roof.
    if(settings.reducedMotion && requested!==active){active=requested;cut=true;}
    if (requested!==active) {
      fade=Math.min(1,fade+dt/lerp(.13,.085,pace));
      if (fade===1) {
        active=requested;
        cut=true;
      }
    } else fade=Math.max(0,fade-dt/lerp(.19,.115,pace));
    const shot=active===1&&cabin?gtrCockpit:shots[active], external=active!==1&&shot.z>0;
    if (windows) windows.visible=active!==1;
    if (cabin) cabin.visible=active===1;
    const narrow=1-smoothstep(camera.aspect,.46,1.1);
    const acceleration=dt>0 ? clamp((speed-previousSpeed)/(dt*55),-1,1) : 0;
    previousSpeed=speed;
    clock+=dt;
    right.set(1,0,0).applyQuaternion(player.quaternion);
    const lateral=local.subVectors(player.position,last).dot(right);
    last.copy(player.position);
    const shift=motion?clamp(-motion.ay*.032,-.48,.48):clamp(-lateral*6,-.5,.5);
    lag=spring(lateralSpring,settings.reducedMotion?0:shift,9,dt,cut);
    bank=cut?0:damp(bank,steer*pace,7,dt);
    surge=spring(surgeSpring,settings.reducedMotion?0:motion?clamp(motion.ax/11,-1,1):acceleration,8,dt,cut);
    // Speed in km/h. Keep building beyond the FOV cap, with a soft ceiling.
    // Integrate frequency so a change of speed never jumps the vibration phase.
    const moving=Math.max(0,speed-8);
    const strength=moving*moving/(moving*moving+190*190);
    const enabled=settings.shake&&!settings.reducedMotion;
    intensity=enabled&&!cut?damp(intensity,strength,6,dt):0;
    meanHeave=cut?heave:damp(meanHeave,heave,9,dt);
    const amount=shot.vibration*intensity;
    let bounce=0,sway=0;
    if(amount>1e-5){
      phase+=dt*(14+23*intensity);
      // Remove sustained suspension displacement. Short road inputs add
      // a bounded kick to a mix of slower body and quicker mount motion.
      const bump=clamp((heave-meanHeave)*100,-.6,.6);
      const grain=motion&&!motion.onRamp ? .38*perlin(motion.s*.48,motion.lane*.42):0;
      bounce=amount*(.54*Math.sin(phase)+.29*Math.sin(phase*1.71+.8)
        +.17*Math.sin(phase*.57)+bump+grain);
      sway=amount*(.63*Math.sin(phase*.73+.4)+.37*Math.sin(phase*1.31));
    }
    const shake=.024*bounce+impact*.075*Math.sin(clock*61);
    const distance=external ? pace*.42+surge*.19+narrow*1.15 : 0;
    heightSetting=cut ? settings.height : damp(heightSetting,settings.height,5,dt);
    const gtrHood=active===2&&player.userData.car==='gtr';
    const height=shot.y+(gtrHood ? .32 : 0)+shot.travel*heightSetting+shake;
    offset.set(external ? lag*(1-.8*narrow) : shot.x||0,height,gtrHood ? -.82 : shot.z+distance);

    if(active===4 && !settings.reducedMotion)offset.x+=.63*Math.sin(clock*.29)*(1-narrow);
    const pan=active===4?offset.x*.085:0;
    const mountYaw=external?follow:heading;
    if(mountYaw)offset.applyAxisAngle(upAxis,mountYaw);
    offset.x+=.009*sway;
    // Sweep the rear boom against traffic expanded by near-plane clearance.
    // Raise before reaching a roof and ease back down once it passes.
    let clearance=0;
    if (external) {
      inverse.copy(player.quaternion).invert();
      for (const car of traffic) {
        if(!car.visible||!Number.isFinite(car.position.lengthSq()))continue;
        local.subVectors(car.position,player.position).applyQuaternion(inverse).applyAxisAngle(upAxis,-mountYaw);
        if (local.z<1.9 || local.z>shot.z+distance+car.userData.length/2+3) continue;
        const dx=Math.max(0,Math.abs(local.x-lag*.5)-Math.abs(lag)*.5);
        const blend=(1-smoothstep(dx,1.3,2.65))*(1-smoothstep(local.z,shot.z+distance+car.userData.length/2,shot.z+distance+car.userData.length/2+3));
        clearance=Math.max(clearance,(local.y+Math.max(2.45,car.userData.height+.65)-height)*blend);
      }
    }
    lift=cut?clearance:Math.max(clearance,damp(lift,clearance,5,dt));
    offset.y+=lift;
    if(!external&&active!==5){
      const body=player.getObjectByName('SprungBody');
      if(body)offset.y+=body.position.y-.49+offset.x*body.rotation.z-offset.z*body.rotation.x;
    }
    camera.position.copy(offset).applyQuaternion(player.quaternion).add(player.position);
    // The current road surface is at .04. Follow the player's local grade
    // while keeping the external mount clear of the road at a crest.
    if (external) camera.position.y=Math.max(camera.position.y,player.position.y+.45,.35);
    const pitch=shot.pitch-(external ? (heightSetting*shot.travel+lift)*.105 : 0)+surge*.009;
    angles.set(pitch,mountYaw-bank*.026+pan,-bank*(external ? .021 : .012)+.014*impact*Math.sin(clock*49));
    rotation.setFromEuler(angles).premultiply(player.quaternion);
    // Preserve an unshaken follow rotation. Small local vibrations must
    // never feed back into the next frame's camera smoothing.
    if (cut) tracking.copy(rotation);
    else tracking.slerp(rotation,1-Math.exp(-dt*10));
    angles.set(.0038*bounce,-.0012*sway,.0016*sway);
    camera.quaternion.copy(tracking).multiply(rotation.setFromEuler(angles));
    const fov=shot.fov+pace*6+narrow*5;
    camera.fov=cut?fov:damp(camera.fov,fov,5,dt);
    camera.updateProjectionMatrix();
    return smoothstep(fade,0,1);
  }

  return {
    next, update,
    finishTransition(speed) {
      if (active!==requested) {
        active=requested;
        update(0,speed,0,true);
      }
      fade=0;
    },
    get name(){return shots[active].name},
    reset(speed,initial=0) {
      active=requested=fade=0;
      phase=clock=0;
      windows=player.getObjectByName('Windows');
      cabin=player.userData.car==='gtr'?player.getObjectByName('Interior'):null;
      active=requested=initial===1&&!windows?0:initial;
      update(0,speed,0,true);
    }
  };
}
