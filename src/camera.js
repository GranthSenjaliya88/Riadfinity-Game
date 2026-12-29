import { Vector3, Quaternion, Euler, MathUtils } from 'three';

const { clamp, damp, smoothstep, lerp } = MathUtils;
// Positions are in metres relative to the player. Forward is local -Z.
const shots = [
  { name:'Chase', y:3.25, z:7, pitch:-.26, fov:54, travel:.7 },
  { name:'Cockpit', x:-.367, y:.997, z:-.055, pitch:-.065, fov:68, travel:.022 },
  { name:'Hood', y:.94, z:-1.39, pitch:-.075, fov:61, travel:.09 },
  // Keep the line to a nearby traffic car above the 1.15 m roof even
  // at minimum height with the longer portrait boom.
  { name:'Low rear', y:1.94, z:5.65, pitch:-.125, fov:58, travel:.17 }
];

export function createCameraRig(camera, player, traffic, settings) {
  const offset = new Vector3(), last = new Vector3(), right = new Vector3();
  const rotation = new Quaternion(), angles = new Euler(0,0,0,'YXZ');
  const local = new Vector3(), inverse = new Quaternion();
  let active=0, requested=0, fade=0, clock=0, previousSpeed=0;
  let bank=0, surge=0, lag=0, lift=0, windows, heightSetting=0;
  camera.near=.035;

  function next() {
    requested=(requested+1)%shots.length;
    if (!windows && requested===1) requested=2;
  }

  function update(dt,speed,steer,cut=false) {
    const pace=clamp(speed/150,0,1);
    // Switch mounts only under full cover. An interpolated path crosses the roof.
    if (requested!==active) {
      fade=Math.min(1,fade+dt/lerp(.13,.085,pace));
      if (fade===1) {
        active=requested;
        cut=true;
      }
    } else fade=Math.max(0,fade-dt/lerp(.19,.115,pace));
    const shot=shots[active], external=shot.z>0;
    if (windows) windows.visible=active!==1;
    const narrow=1-smoothstep(camera.aspect,.46,1.1);
    const acceleration=dt>0 ? clamp((speed-previousSpeed)/(dt*55),-1,1) : 0;
    previousSpeed=speed;
    clock+=dt;
    right.set(1,0,0).applyQuaternion(player.quaternion);
    const lateral=local.subVectors(player.position,last).dot(right);
    last.copy(player.position);
    lag=cut?0:clamp((lag-lateral)*Math.exp(-dt*8),-.5,.5);
    bank=cut?0:damp(bank,steer*pace,7,dt);
    surge=cut?0:damp(surge,acceleration,5,dt);
    const shake=settings.shake ? pace*pace*Math.sin(clock*31)*.004 : 0;
    const distance=external ? pace*.42+surge*.12+narrow*1.15 : 0;
    heightSetting=cut ? settings.height : damp(heightSetting,settings.height,5,dt);
    const height=shot.y+shot.travel*heightSetting+shake;
    offset.set(external ? lag*(1-.8*narrow) : shot.x||0,height,shot.z+distance);

    // Sweep the rear boom against traffic expanded by near-plane clearance.
    // Raise before reaching a roof and ease back down once it passes.
    let clearance=0;
    if (external) {
      inverse.copy(player.quaternion).invert();
      for (const car of traffic) {
        if(!car.visible)continue;
        local.subVectors(car.position,player.position).applyQuaternion(inverse);
        if (local.z<1.9 || local.z>offset.z+car.userData.length/2+3) continue;
        const dx=Math.max(0,Math.abs(local.x-offset.x*.5)-Math.abs(offset.x)*.5);
        const blend=(1-smoothstep(dx,1.3,2.65))*(1-smoothstep(local.z,offset.z+car.userData.length/2,offset.z+car.userData.length/2+3));
        clearance=Math.max(clearance,(local.y+Math.max(2.45,car.userData.height+.65)-height)*blend);
      }
    }
    lift=cut?clearance:Math.max(clearance,damp(lift,clearance,5,dt));
    offset.y+=lift;
    camera.position.copy(offset).applyQuaternion(player.quaternion).add(player.position);
    // The current road surface is at .04. Follow the player's local grade
    // while keeping the external mount clear of the road at a crest.
    if (external) camera.position.y=Math.max(camera.position.y,player.position.y+.45,.35);
    const pitch=shot.pitch-(external ? (heightSetting*shot.travel+lift)*.105 : 0)+surge*.009;
    angles.set(pitch,-bank*.026,-bank*(external ? .021 : .012));
    rotation.setFromEuler(angles).premultiply(player.quaternion);
    if (cut) camera.quaternion.copy(rotation);
    else camera.quaternion.slerp(rotation,1-Math.exp(-dt*10));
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
      windows=player.getObjectByName('Windows');
      active=requested=initial===1&&!windows?0:initial;
      update(0,speed,0,true);
    }
  };
}
