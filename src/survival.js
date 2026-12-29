import {random,smoothstep,lerp} from './route.js';

export const models=[
  ['Compact',1.72,3.7,1.49,72],['Sedan',1.83,4.65,1.45,84],
  ['SUV',1.94,4.85,1.82,69],['Van',2,5.5,2.36,62],
  ['Truck',2.38,8.5,3.45,51],['Bus',2.44,10.6,3.18,56]
];
export const hazards=[
  ['Fallen rocks',2.9,3],['Roadworks',3,2],['Flooding',3.15,9],
  ['Breakdown',1.83,4.65],['Fallen tree',3.16,1.35]
];

// Slab test in road coordinates. Sweep relative motion along both axes
// so a glancing contact between frames also counts.
export function intersects(x0,z0,x1,z1,w,l){
  let enter=0,exit=1;
  for(const [a,b,r] of [[x0,x1,w],[z0,z1,l]]){
    if(a===b){if(Math.abs(a)>r)return false;continue;}
    const t=(-r-a)/(b-a),u=(r-a)/(b-a);
    enter=Math.max(enter,Math.min(t,u));
    exit=Math.min(exit,Math.max(t,u));
  }
  return enter<=exit;
}

export function createRun(seed,cars){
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
  // All cars converge to a single channel through a hazard. Between
  // events both outer lanes are free for at least 215 m at max difficulty.
  function path(s,d){
    const e=previous&&s-previous.at<next.at-s?previous:next;
    const r=Math.abs(e.at-s);
    const outside=-e.safe;
    const cruise=d.preferOuter?outside:0;
    return lerp(e.flow,cruise,smoothstep(r,105,193))*(1-smoothstep(r,204,285));
  }
  function spawn(d,ahead,s){
    d.ahead=ahead;
    d.cruise=models[d.type][4]*(.85+.29*rng())-difficulty(s)*7;
    d.speed=d.cruise;
    d.preferOuter=rng()<.62;
    d.lane=path(s+ahead,d);
    d.passed=false;d.clearance=Infinity;d.braking=false;
  }
  let offset=95;
  for(const d of cars){
    spawn(d,offset,0);
    offset+=106+rng()*24;
  }
  function step(dt,s,speed,oldLane,lane,bounds,severity){
    const delta=speed*dt/3.6;
    if(s-next.at>34)advanceEvent();
    let feedback=null,impact=0;
    stats.max=Math.max(stats.max,speed);
    function hit(relative,object){
      const damage=object===2?16:Math.min(100,Math.round(10+Math.pow(Math.max(relative,0)/105,1.65)*90));
      impact=Math.max(impact,damage);
      stats.health=Math.max(0,stats.health-damage);
      feedback='Impact  −'+damage+' HP';
    }
    next.ahead=next.at-s;
    if(!next.hit&&intersects(oldLane-next.lane,next.ahead+delta,lane-next.lane,next.ahead,
      bounds.halfWidth+next.width/2,bounds.halfLength+next.length/2)){
      next.hit=true;hit(speed,next.type);
    }
    cars.sort((a,b)=>b.ahead-a.ahead);
    let front=null;
    const gap=lerp(89,77,difficulty(s));
    for(const d of cars){
      const z=d.ahead,x=d.lane;
      const distance=front?front.ahead+delta-z:Infinity;
      const free=d.cruise*(1-.28*severity);
      // The same spacing applies in adjacent lanes, allowing a safe merge.
      let target=front?Math.min(free,front.speed+Math.max(0,distance-gap)*1.3):free;
      // Yield when the player brakes after passing or merges in front.
      const rearGap=-z-bounds.halfLength-d.length/2;
      const yielding=rearGap>=0&&rearGap<18&&Math.abs(x-lane)<3.4;
      if(yielding)target=Math.min(target,Math.max(0,speed+(rearGap-9)*2));
      const v=d.speed+Math.max(-26*dt,Math.min(8*dt,target-d.speed));
      d.speed=Math.min(v,front?Math.max(0,(distance-gap)*3.6/dt):Infinity);
      if(yielding)d.speed=Math.min(d.speed,speed+Math.max(0,rearGap-1)*3.6/dt);
      d.braking=d.speed<free-2;
      d.ahead+=d.speed*dt/3.6-delta;
      d.lane=path(s+d.ahead,d);
      const w=bounds.halfWidth+d.width/2,l=bounds.halfLength+d.length/2;
      if(intersects(oldLane-x,z,lane-d.lane,d.ahead,w,l)){
        hit(Math.abs(speed-d.speed),-1);
        d.ahead=-100;
        continue;
      }
      if(Math.abs(d.ahead)<=l)d.clearance=Math.min(d.clearance,Math.abs(lane-d.lane)-w);
      if(!d.passed&&z>=-l&&d.ahead< -l){
        d.passed=true;
        const close=d.clearance<.55;
        stats.passes++;
        if(close)stats.near++;
        stats.bonus+=close?175:50;
        stats.coins+=close?4:1;
        feedback=close?'Near miss  +175':'Overtake  +50';
      }
      front=d;
    }
    let far=Math.max(0,...cars.map(d=>d.ahead));
    for(const d of cars){
      if(d.ahead< -24){
        far=Math.max(150,far+gap+10+rng()*20);
        spawn(d,far,s);
      }
    }
    // When the player stops, cars may leave the pool ahead. Re-enter
    // beyond sight only after the entire near field has cleared.
    if(cars.every(d=>d.ahead>600)){
      let at=465;
      for(const d of cars){spawn(d,at,s);at+=gap+16;}
    }
    stats.score=Math.floor(s)+stats.bonus;
    return {feedback,impact,event:next,speed:impact?speed*Math.max(.18,.78-impact*.006):speed};
  }
  return {stats,step,get event(){return next}};
}
