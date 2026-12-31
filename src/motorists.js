import {clamp,damp,corners,suspension,ackermann,tire,spec} from './dynamics.js';
import {lerp,smoothstep} from './route.js';

const laneWidth=3.6;
const lanes=[-laneWidth,0,laneWidth];
// Mass (kg), comfortable acceleration and maximum braking (m/s²),
// minimum and maximum free-flow cruise speed (km/h).
const classes=[
  [1180,2.2,7.1,80,120],[1530,2.55,7.8,85,135],[2030,1.92,7.1,85,130],[2550,1.57,6.6,75,110],
  [9100,1.02,5.6,65,90],[10500,1.13,5.4,70,100],[2390,1.81,6.8,80,125],
  [1590,2.4,7.3,85,130],[1760,3.45,8.2,100,165]
];
const profiles=[
  ['cautious',.1,1.95,3.9,.16],['normal',.36,1.56,3.5,.12],['confident',.57,1.42,3.25,.085],
  ['impatient',.74,1.26,3.1,.094],['aggressive',.91,1.08,2.95,.07]
];
const occupies=(d,x)=>Math.abs(d.lane-x)<2.3||d.to===x||
  (d.predictedLane!==undefined&&Math.abs(d.predictedLane-x)<2.3);
export function stoppingDistance(speed,decel,reaction=0){
  const v=Math.max(0,speed);
  return v*reaction+v*v/(2*Math.max(.8,decel));
}
export function conflict(a,b,time){
  const dx=b.lane-a.lane,dz=b.ahead-a.ahead;
  const vx=(b.lateral??0)-(a.lateral??0),vz=(b.speed-a.speed)/3.6;
  const t=clamp(-(dx*vx+dz*vz)/Math.max(.001,vx*vx+vz*vz),0,time);
  return {time:t,distance:Math.hypot(dx+t*vx,dz+t*vz)};
}
const separation=(a,b)=>.5*(a.length+b.length);

export function densityAt(s,phase){
  const wave=.54+.38*Math.sin(s/683+phase)+.2*Math.cos(s/319+phase);
  // A long lull lets the last platoon clear before new arrivals.
  const lull=smoothstep(Math.sin(s/1550+phase),.87,.98);
  return clamp(wave,0,1)*(1-lull);
}

// The planner supplies a target acceleration. Resolve traction and load at
// each contact patch for nearby cars. Distant cars use the same plan with
// a cheaper longitudinal integrator. Wheel state is retained across LODs.
function resolveContacts(d,dt,s,curve,grip){
  const car=d.chassis;
  const u=d.speed/3.6,rate=d.turnRate+curve*u;
  const angle=clamp(Math.atan2(car.wheelbase*rate,Math.max(3,u)),-.42,.42);
  d.body=suspension(d.contacts,car,d.acceleration,u*rate,s,d.lane,Math.min(dt,1/120));
  let force=0;
  for(const w of d.contacts){
    w.angle=w.front?ackermann(angle,car.wheelbase,car.frontTrack,w.side):0;
    const demand=d.acceleration*w.load/9.81;
    const lateral=rate*car.frontWeight*car.wheelbase-u*u*curve/157;
    w.previousSpin=w.spin;
    tire(w,u,lateral,rate,grip,Math.max(0,demand),Math.max(0,-demand),false,dt);
    force+=w.fx;
  }
  return force/car.mass;
}

export function createMotorists(cars,rng,opposite=false){
  const phase=rng()*Math.PI*2;
  let clock=0,frontDelay=0,rearDelay=1.8;
  const player={length:4.5,width:1.93,ahead:0};
  const active=[];
  function spawn(d,z,x,density){
    const [mass,accel,stop,low,maxSpeed]=classes[d.type];
    const roll=rng();
    const [personality,pace,headway,duration,reaction]=profiles[roll<.18?0:roll<.57?1:roll<.76?2:roll<.92?3:4];
    const heavy=d.type===4||d.type===5;
    const cruise=lerp(low,maxSpeed,clamp(pace+.34*(rng()-.5),0,1));
    const speed=cruise*(1-.55*smoothstep(density,.76,1));
    Object.assign(d,{active:true,ahead:z,prevAhead:z,lane:x,prevLane:x,to:x,from:x,
      mass,accel,stop,personality,maxSpeed,reaction,confidence:pace,
      headway:headway+(heavy?.4:0),duration:duration+(heavy?.7:0),
      cruise,speed,heavy,yaw:0,prevYaw:0,signal:0,change:0,wait:0,decision:0,demand:0,contact:false,
      brakeHold:0,braking:false,passed:z<0,crashed:false,clearance:Infinity,
      lastSignal:0,turnRate:0,acceleration:0,lateral:0,impactV:0});
    const width=d.width*.85;
    d.chassis??={...spec,wheelbase:d.length*.58,frontTrack:width,rearTrack:width,
      ...d.axles,mass,frontWeight:heavy?.41:.52,comHeight:heavy?.91:.55};
    d.contacts??=corners(d.chassis);
    d.impactYaw=d.yawVelocity=0;
    d.contacts.body=null;
    for(const w of d.contacts){
      w.rolling=w.initialized=false;
      w.spin=w.previousSpin=w.slip=w.velocity=w.compression=0;
    }
    d.body=null;
    active.push(d);
  }
  function init(event){
    let z=opposite?-415:31;
    for(const [i,d] of cars.entries()){
      d.active=false;d.ahead=d.prevAhead=900;d.lane=0;d.signal=0;d.speed=0;
      if(z>554)continue;
      let x=i===0?0:i===1&&!opposite?-event.safe:lanes[(i+1)%3];
      if(!opposite&&z<120&&x===event.safe)x=-event.safe;
      if(z>event.at-105&&x===event.lane)x=event.flow;
      while(active.some(other=>other.lane===x&&z-other.ahead<34))z+=9;
      spawn(d,z,x,.57);
      if(!opposite&&i===0)d.speed=d.cruise=Math.min(64,d.cruise);
      z+=13+rng()*18;
    }
  }
  function clear(d,x){
    if(x< -laneWidth||x>laneWidth)return false;
    for(const other of active){
      if(other===d||!occupies(other,x))continue;
      const dz=other.ahead-d.ahead;
      const rate=(d.speed-other.speed)/3.6;
      const gap=Math.abs(dz)-separation(d,other);
      if(conflict(d,other,d.duration+.6).distance<separation(d,other)+1)return false;
      if(gap<7+Math.max(0,Math.sign(dz)*rate)*(d.duration+.85)+.29*Math.max(d.speed,other.speed)/3.6)return false;
    }
    return true;
  }
  function leader(d,x){
    let front=null;
    for(const other of active){
      if(other===d||other.ahead<=d.ahead||!occupies(other,x))continue;
      if(!front||other.ahead<front.ahead)front=other;
    }
    return front;
  }
  function choose(d,obstacle,blocked){
    const x=d.to,front=leader(d,x);
    const queue=front&&front.ahead-d.ahead<Math.max(18+d.speed*(.64+.22*d.confidence),d.stopping)&&front.speed<d.cruise-6;
    const must=blocked===x&&obstacle>0&&obstacle<Math.max(145,d.speed*2.35);
    const can=y=>!(blocked===y&&obstacle> -15&&obstacle<235)&&clear(d,y);
    let target=x;
    if(must||queue){
      for(const y of [x-laneWidth,x+laneWidth]){
        if(!can(y))continue;
        const ahead=leader(d,y);
        if(!must&&ahead&&ahead.ahead-d.ahead<55&&ahead.speed<=front.speed+3)continue;
        if(!must&&d.heavy&&y<0)continue;
        target=y;break;
      }
    }else if(x<laneWidth&&can(x+laneWidth)){
      const next=leader(d,x+laneWidth);
      if(!next||next.ahead-d.ahead>69||next.speed>=d.cruise-3)target=x+laneWidth;
    }
    if(target===x)return;
    d.from=x;d.to=target;d.change=-.88-rng()*.4;
    d.signal=Math.sign(target-x);
  }
  function plan(d,severity,hazard,density){
    const obstacle=hazard.ahead-d.ahead;
    if(!d.signal&&d.wait<=0&&(d.speed>15||obstacle<85&&obstacle>0&&hazard.lane===d.to))choose(d,obstacle,hazard.lane);
    const v=d.speed/3.6;
    const free=d.cruise/3.6*(1-.31*severity)*(1-.58*smoothstep(density,.76,1));
    const time=d.headway*(1+.65*severity);
    let demand=d.accel*(1-(v/free)**4);
    // Intelligent Driver Model. Include both lanes from signal to merge.
    function follow(gap,other){
      const reserve=d.stopping-stoppingDistance(other,Math.max(1,d.available));
      const desired=3+Math.max(0,reserve,v*time+v*(v-other)/(2*Math.sqrt(d.accel*2.35)));
      demand=Math.min(demand,d.accel*(1-(v/free)**4-(desired/Math.max(.2,gap))**2));
    }
    const a=leader(d,d.from),b=d.signal?leader(d,d.to):null;
    if(a)follow(a.ahead-d.ahead-separation(d,a),a.speed/3.6);
    if(b&&b!==a)follow(b.ahead-d.ahead-separation(d,b),b.speed/3.6);
    if(obstacle>0&&occupies(d,hazard.lane)&&!hazard.hit){
      // Stop with enough road in reserve to pull around the obstruction
      // when the adjacent lane opens up.
      const reserve=d.signal&&d.change>=0?0:15;
      follow(obstacle-(d.length+hazard.length)/2-reserve,0);
    }
    d.demand=clamp(demand,-d.available,d.accel);
  }
  function update(dt,s,delta,speed,lane,bounds,severity,hazard,road,grip,separated=false,merging=false,lateral=0){
    clock+=dt;
    const at=s+clock*12;
    const density=densityAt(at+490,phase);
    active.length=0;
    let spare;
    for(const d of cars){
      if(d.active&&(d.ahead< (opposite?-540:-86)||d.ahead>645))d.active=false;
      if(d.active)active.push(d);
      else spare??=d;
    }
    frontDelay-=Math.max(0,delta-17*dt);
    rearDelay-=dt;
    if(spare){
      const rear=rearDelay<=0&&speed<90;
      const flow=rear?densityAt(at-75,phase):density;
      if((rear||frontDelay<=0)&&flow>.07){
        const z=rear?(opposite?-490:-74):490+rng()*19;
        const start=Math.floor(rng()*3);
        for(let i=0;i<3;i++){
          const x=lanes[(start+i)%3];
          if(x===hazard.lane&&Math.abs(z-hazard.ahead)<150)continue;
          if(active.some(other=>occupies(other,x)&&Math.abs(other.ahead-z)<lerp(48,25,flow)))continue;
          spawn(spare,z,x,flow);
          if(rear)rearDelay=lerp(8,1.4,flow)*(.7+rng()*.72);
          else frontDelay=lerp(80,9,Math.sqrt(flow))*(.55+.84*rng());
          break;
        }
      }
    }
    // Reserve a gap for a descending car just as for a signalling driver.
    Object.assign(player,{speed,lateral,lane:separated?Infinity:lane,to:merging?-laneWidth:undefined,
      predictedLane:separated?undefined:lane+clamp(lateral*1.1,-5,5),
      width:bounds.halfWidth*2,length:bounds.halfLength*2});
    active.sort((a,b)=>b.ahead-a.ahead);
    active.push(player);
    for(let i=0;i<active.length-1;i++){
      const d=active[i];
      d.prevAhead=d.ahead;d.prevLane=d.lane;d.prevYaw=d.yaw;
      d.wait-=dt;d.decision-=dt;
      if(d.decision<=0){
        d.decision=Math.abs(d.ahead)<105?d.reaction:.31;
        const slope=road?.pitch?.(s+d.ahead)??0;
        d.available=Math.max(1.4,Math.min(d.stop*(1-.29*severity),9.81*(grip??1)*Math.cos(slope))+9.81*Math.sin(slope));
        d.stopping=stoppingDistance(d.speed/3.6,d.available,d.reaction+.35);
        player.predictedLane=separated?undefined:lane+clamp(lateral*1.1,-5,5);
        const danger=conflict(d,player,2.2);
        if(!separated&&danger.distance<separation(d,player)+1&&d.ahead<0&&danger.time>.1)
          player.predictedLane=lane+lateral*danger.time;
        plan(d,severity,hazard,densityAt(at+d.ahead,phase));
      }
      if(d.signal){
        if(d.change<0&&d.change+dt>=0&&!clear(d,d.to)){
          d.signal=0;d.to=d.from;d.wait=1;
        }else{
          // Advance the planned arc with travel so queues cannot slide
          // across a lane at rest. Creep only once the merge is clear.
          d.change+=dt*(d.change<0?1:Math.min(1,d.speed/16));
          const t=clamp(d.change/d.duration,0,1);
          d.lane=lerp(d.from,d.to,t*t*t*(10+t*(-15+6*t)));
          if(t===1){d.signal=0;d.from=d.to;d.wait=2.2+rng()*3.5;}
        }
      }else{
        d.lane+=d.impactV*dt;
        d.impactV*=Math.exp(-dt*4);
        d.lane=damp(d.lane,d.to,1.35,dt);
      }
      const before=d.speed;
      d.acceleration=damp(d.acceleration,d.demand??0,d.demand< -3?12:4,dt);
      let accel=d.acceleration;
      if(Math.abs(d.ahead)<85){
        const curve=road?.curvature(s+d.ahead)??0;
        accel=resolveContacts(d,dt,s+d.ahead,curve,grip??1.04*(1-.45*severity));
      }
      d.speed=Math.max(0,d.speed+accel*dt*3.6);
      // Hard no-penetration backstop for emergency stops and cut-ins.
      let room=Infinity;
      for(let j=i-1;j>=0;j--){
        const front=active[j];
        if(Math.abs(front.lane-d.lane)<(front.width+d.width)/2+.14)
          room=Math.min(room,front.ahead+delta-d.ahead-separation(front,d)-1.2);
      }
      if(!separated&&d.ahead< -separation(d,player)&&Math.abs(lane-d.lane)<(d.width+player.width)/2)
        room=Math.min(room,delta-d.ahead-separation(d,player)-.65);
      if(!hazard.hit&&hazard.ahead+delta>d.ahead&&Math.abs(hazard.lane-d.lane)<(hazard.width+d.width)/2)
        room=Math.min(room,hazard.ahead+delta-d.ahead-separation(d,hazard)-1);
      d.speed=Math.min(d.speed,Math.max(0,room*3.6/dt));
      d.brakeHold=before-d.speed>3*dt?.36:Math.max(0,d.brakeHold-dt);
      d.braking=d.brakeHold>0;
      const travel=d.speed*dt/3.6;
      if(Math.abs(d.ahead)>=85)for(const w of d.contacts){
        w.previousSpin=w.spin;w.spin-=travel/w.radius;
      }
      d.ahead+=travel-delta;
      d.lateral=(d.lane-d.prevLane)/dt;
      d.impactYaw=(d.impactYaw+d.yawVelocity*dt)*Math.exp(-dt*2);
      d.yawVelocity*=Math.exp(-dt*4);
      d.yaw=-Math.atan2(d.lateral,Math.max(5,d.speed/3.6))-d.impactYaw;
      d.turnRate=damp(d.turnRate,(d.prevYaw-d.yaw)/dt,9,dt);
    }
    active.pop();
    return active;
  }
  return {init,update};
}
