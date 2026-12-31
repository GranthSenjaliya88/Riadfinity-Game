// Explicit test driver. Unlike the production rack this supplies steering
// corrections to track a line. All inputs pass through the normal controls.
import {junction} from '../src/interchange.js';
import {clamp} from '../src/dynamics.js';
const ease=x=>.5-.5*Math.cos(Math.PI*clamp(x,0,1));
export function pilot(path,m,exit=false){
  if(!m)return 0;
  const car=m.profile,pace=Math.max(1,m.u);
  const look=Math.max(7,pace*(car.mass>8000?.88:.69));
  const target=m.s+look;
  const x=!exit?0:target<104?7.72*ease((target-20)/76):
    target<344?junction(path,target).offset:-7.72+4.12*ease((target-347)/60);
  const error=path.x(target)+x-path.x(m.s)-m.lane;
  const bearing=Math.atan2(error,look)+m.roadYaw+m.yaw;
  const lock=Math.atan(car.wheelbase/(car.wheelbase/Math.tan(car.lock?car.lock*Math.PI/180:35*Math.PI/180)+car.frontTrack/2));
  const max=Math.min(lock,Math.atan(car.wheelbase*10.8/(pace*pace+12))+.013);
  const angle=Math.atan(2*car.wheelbase*Math.sin(bearing)/Math.hypot(look,error));
  return clamp(angle/max*(car.steeringRatio??14)/14/(car.steerGain??1),-1,1);
}
