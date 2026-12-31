import {surface,pavement,friction} from './pavement.js';
export {surface};
export const gravity=9.81;
// SI units, +x to the driver's right, positive steering and yaw rate turn right.
// The chassis render transform converts this convention to Three's -Z forward.
export const STEP_SECONDS=1/120;
export const spec={
  mass:1450,inertia:2290,comHeight:.47,frontWeight:.47,
  wheelbase:2.557,frontTrack:1.647,rearTrack:1.576,
  frontRadius:.323,rearRadius:.337,halfWidth:.962,halfLength:2.25
};
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const damp=(a,b,rate,dt)=>a+(b-a)*-Math.expm1(-rate*dt);

export function ackermann(angle,wheelbase,track,side){
  const t=Math.tan(angle);
  return Math.atan2(wheelbase*t,wheelbase-side*.5*track*t);
}

export function corners(car){
  return [-1,1,-1,1].map((side,i)=>{
    const front=i<2;
    return {front,side,x:side*(front?car.frontTrack:car.rearTrack)*.5,
      arm:car.wheelbase*((front?1:0)-car.frontWeight),
      radius:front?car.frontRadius:car.rearRadius,
      angle:0,spin:0,omega:0,slip:0,slipAngle:0,load:0,
      road:0,compression:0,velocity:0};
  });
}

// The road is a height field. Cast along the local road normal, sampling
// each wheel at its own rotated patch. All lengths are relative to static sag.
export function suspension(wheels,car,ax,ay,s,lane,dt,contact=surface,heading=0,grade=0,material,downforce=0){
  const b=wheels.body??={pitch:0,roll:0,heave:0,pitchRate:0,rollRate:0,rise:0};
  const co=Math.cos(heading),si=Math.sin(heading),m=car.mass;
  const length=car.wheelbase,track=(car.frontTrack+car.rearTrack)/2;
  const travel=car.travel??.1,weight=m*gravity*Math.cos(grade);
  let vertical=-weight-downforce,pitch=m*ax*car.comHeight,roll=m*ay*car.comHeight;
  for(const w of wheels){
    const z=s+w.arm*co-w.x*si,x=lane+w.arm*si+w.x*co;
    const h=contact(z,x),ground=typeof h==='number'?h:h?.height;
    const exists=Number.isFinite(ground);
    w.patchS=z;w.patchX=x;
    w.material=h?.material??(contact===surface?pavement(x,material):material??'deck');
    w.friction=h?.friction??friction[w.material]??1;
    const height=b.heave+b.pitch*w.arm+b.roll*w.x;
    const raw=exists?ground-height:-travel;
    w.contact=exists&&raw> -travel;
    w.distance=exists?w.radius-raw:Infinity;
    w.road=w.contact?ground:height-travel;
    const prior=w.compression;
    w.compression=clamp(raw,-travel,travel);
    w.velocity=w.initialized?(w.compression-prior)/dt:0;
    w.initialized=true;
    const sample=(s,x)=>{const p=contact(s,x);return (typeof p==='number'?p:p?.height)??ground};
    const dx=exists?(sample(z,x+.1)-sample(z,x-.1))*5:0;
    const dz=exists?(sample(z+.1,x)-sample(z-.1,x))*5:0;
    const norm=Math.hypot(dx,1,dz);
    w.normal=h?.normal??{x:-dx/norm,y:1/norm,z:dz/norm};
    w.inclination=grade+Math.atan(dz);
    w.bump=Math.max(0,raw-travel);
  }
  for(const [i,w] of wheels.entries()){
    const share=(w.front?car.frontWeight:1-car.frontWeight)/2;
    const mass=m*share,rest=weight*share;
    const k=car.frequency?mass*(2*Math.PI*car.frequency)**2:(car.spring??49500)*mass/362.5;
    const c=2*(car.dampingRatio??.61)*Math.sqrt(k*mass);
    const bar=(car.bar??13000)*(w.compression-wheels[i^1].compression);
    const support=rest+k*(w.compression+4*w.bump)+c*w.velocity+bar;
    w.load=w.contact?clamp(support,0,rest*4):0;
    w.contact=w.load>0;
    vertical+=w.load;
    pitch+=w.arm*w.load;
    roll+=w.x*w.load;
  }
  // Reaction torque around the sprung centre of mass. No second algebraic
  // weight transfer term is added to the resulting contact forces.
  b.rise+=vertical/m*dt;
  b.pitchRate+=pitch/(m*length**2*.23)*dt;
  b.rollRate+=roll/(m*track**2*.22)*dt;
  b.heave+=b.rise*dt;b.pitch+=b.pitchRate*dt;b.roll+=b.rollRate*dt;
  return {...b};
}

const torqueCurve=[[820,165],[1900,218],[3200,260],[4500,287],[5600,294],[6400,271],[7150,214]];
export function torque(rpm,curve=torqueCurve){
  for(let i=1;i<curve.length;i++){
    const [b,y]=curve[i], [a,x]=curve[i-1];
    if(rpm<=b)return x+(y-x)*clamp((rpm-a)/(b-a),0,1);
  }
  return 0;
}
const ratios=[0,3.48,2.19,1.56,1.23,1.01,.85];
export function transmission(state,u,radius,dt,car){
  if(car?.gears){
    const {gears,reverseRatio,finalDrive,idle,launch,redline,shiftTime}=car;
    const shaft=Math.abs(u)*60*finalDrive/(2*Math.PI*radius);
    const up=redline*(.56+.405*state.throttle);
    state.shift=Math.max(0,state.shift-dt);
    let gear=state.reverse?-1:Math.max(1,state.gear);
    if(gear>0&&!state.shift){
      if(gear<gears.length&&shaft*gears[gear-1]>up)gear++;
      else if(gear>1&&shaft*gears[gear-2]<up*.88)gear--;
    }
    if(gear!==state.gear)state.shift=shiftTime;
    state.gear=gear;
    const ratio=gear<0?reverseRatio:gears[gear-1];
    const target=Math.max(idle+(launch-idle)*state.throttle,shaft*ratio);
    state.rpm=damp(state.rpm,clamp(target,idle,redline),25,dt);
    const spool=state.throttle*clamp((state.rpm-idle)/(launch-idle),0,1);
    state.boost=car.boostTime?damp(state.boost??0,spool,spool>state.boost?1/car.boostTime:6,dt):0;
    const full=Math.min(torque(state.rpm,car.curve),car.power*9549.3/state.rpm);
    state.torque=full*(1-car.boostShare*(1-state.boost));
    const clutch=1-.83*Math.sin(Math.PI*state.shift/shiftTime);
    return state.torque*ratio*finalDrive*car.efficiency*clutch/radius;
  }
  const rpm=Math.abs(u)*60/(2*Math.PI*radius)*3.82;
  state.shift=Math.max(0,state.shift-dt);
  const up=4150+2480*state.throttle;
  let gear=state.gear;
  if(state.reverse)gear=-1;
  else if(gear<1)gear=1;
  else if(!state.shift){
    if(gear<6&&rpm*ratios[gear]>up)gear++;
    else if(gear>1&&rpm*ratios[gear-1]<up-910)gear--;
  }
  if(state.gear!==gear)state.shift=.17;
  state.gear=gear;
  const ratio=gear<0?3.1:ratios[gear];
  const target=Math.max(820+state.throttle*1520,rpm*ratio);
  state.rpm=damp(state.rpm,clamp(target,820,7150),22,dt);
  return torque(state.rpm)*ratio*3.82*.91/radius*(state.shift>0?.18:1);
}

// Combined slip: longitudinal tire effort and cornering draw from one
// friction circle. Slip control modulates demanded force at each contact.
export function tire(w,u,v,r,grip,drive,brake,handbrake,dt,brakeTune=1,car){
  const c=Math.cos(w.angle),s=Math.sin(w.angle);
  // Dot v + omega × arm with rolling and cross-tire unit vectors.
  const forward=u-w.x*r,side=v+w.arm*r;
  const along=w.along=forward*c+side*s,across=w.across=side*c-forward*s;
  const pace=Math.max(3,Math.abs(along)),radius=w.radius;
  w.slipAngle=Math.atan2(across,pace);
  const base=car?car.mass*gravity*(w.front?car.frontWeight:1-car.frontWeight)/2:w.load;
  const peak=w.capacity=grip*(w.friction??1)*w.load*clamp(1-.07*(w.load/Math.max(1,base)-1),.83,1);
  const park=handbrake&&!w.front;
  const direction=Math.sign(along||u);
  const braking=brake>0;
  const control=braking?Math.min(.998,(car?.abs??.946)+.16*(brakeTune-1)):(car?.traction??.94);
  const desired=drive-direction*brake;
  w.abs=!park&&braking&&Math.abs(desired)>peak*control;
  w.tcs=!park&&!braking&&Math.abs(desired)>peak*control;
  const curve=car?.tireCurve,critical=curve?.peakSlip??.095;
  const I=car?.wheelInertia??1.65;
  if(!w.rolling){w.omega=along/radius;w.rolling=true}
  const torque=clamp(desired,-peak*control,peak*control)*radius;
  w.driveTorque=drive*radius;w.brakeTorque=brake*radius;
  const parkTorque=park?(car?.brakeTorque??6300)*.29:0;
  // Implicit wheel inertia solve for the stiff linear part of the tire
  // curve. Brakes may stop a wheel but cannot spin it backwards.
  w.brakeTorque+=parkTorque;
  const stiffness=peak/(pace*critical);
  const free=w.omega+dt*(peak?torque:drive*radius)/I;
  const spin=(free+dt*radius*stiffness*along/I)/(1+dt*radius**2*stiffness/I);
  const next=Math.sign(spin)*Math.max(0,Math.abs(spin)-dt*parkTorque/(I+dt*radius**2*stiffness));
  const slip=(next*radius-along)/pace;
  const sliding=curve?.sliding??.84;
  const loss=clamp((Math.abs(slip)-critical)*3,0,1);
  const longitudinal=clamp(slip/critical,-1,1)*peak*(1-loss*(1-sliding));
  // Integrate the reaction from the saturated contact as well as the shaft.
  const driven=free-dt*radius*longitudinal/I;
  w.omega=Math.sign(driven)*Math.max(0,Math.abs(driven)-dt*parkTorque/I);
  if(!braking&&!park&&!drive&&Math.abs(w.omega*radius-along)<.003)w.omega=along/radius;
  w.slip=(w.omega*radius-along)/pace;
  w.spin-=w.omega*dt;
  w.gripRecovery=damp(w.gripRecovery??1,1-loss*.84,loss?38:9,dt);
  const available=Math.sqrt(Math.max(0,peak*peak-longitudinal*longitudinal));
  const postPeak=1-(1-sliding)*clamp((Math.abs(w.slipAngle)-.13)/.32,0,1);
  const lateral=-available*postPeak*w.gripRecovery*Math.tanh(w.load*(curve?.stiffness??16)*w.slipAngle/Math.max(1,available));
  w.longitudinal=longitudinal;w.lateral=lateral;
  w.fx=longitudinal*c-lateral*s;
  w.fy=lateral*c+longitudinal*s;
}
