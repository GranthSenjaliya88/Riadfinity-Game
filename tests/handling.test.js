import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriving} from '../src/driving.js';
import {createSimulation} from '../src/simulation.js';
import {profiles} from '../src/vehicle-profiles.js';
import {STEP_SECONDS as dt} from '../src/dynamics.js';
import {route} from '../src/route.js';
import {DIVIDE,perlin} from '../src/pavement.js';
import {createRun,models} from '../src/survival.js';
import {resolveImpact} from '../src/impact.js';
import {conflict,stoppingDistance} from '../src/motorists.js';
import {pilot} from './test-driver.js';
import {scatterGrid} from '../src/spacing.js';
import {FACE} from '../src/barriers.js';

const tune={gas:30,turn:1,top:240,brake:55},options={sensitivity:100,auto:false};
const controls=(steer,grip=1)=>({steer,throttle:1,braking:1,grip});
const weather={value:{},step:(dt,s,u,steer)=>controls(steer)};
const pad={left:-500,right:500,contact:()=>0};
function session(car,speed,lane=0,grip=1,road=pad){
  const d=createDriving(car);d.reset({},speed);
  let s=0;
  return (steer=0,keys={})=>{
    const m=d.step(dt,speed,lane,keys,controls(steer,grip),tune,options,0,s,0,road);
    s+=m.travel;lane=m.lane;speed=m.speed;
    for(const w of m.wheels)assert.ok(Math.hypot(w.fx,w.fy)<=w.capacity+.001);
    assert.ok(Math.abs(m.orientation.length()-1)<1e-9);
    m.s=s;return m;
  };
}
const results=[];
for(const id of ['bugatti','gtr']){
  const p=profiles[id];
  test(p.name+' acceleration, dry/wet braking, high speed and reverse',()=>{
    let f=session(p,0),m,t=0,hundred;
    while(t<15){
      m=f(0,{gas:1});t+=dt;
      if(m.speed>=100&&!hundred)hundred=t;
      if(m.speed>=200)break;
    }
    assert.ok(hundred>2&&hundred<4&&m.speed>=200);
    const high=m.speed;
    for(let i=0;i<120;i++)m=f();
    assert.ok(m.speed>180&&m.speed<high);
    const stops=[];
    for(const grip of [1,.65]){
      f=session(p,100,0,grip);
      let n=0;
      do{m=f(0,{brake:1});n++}while(m.speed>0&&n<800);
      assert.equal(m.speed,0);
      stops.push(m.s);
    }
    assert.ok(stops[1]>stops[0]*1.35);
    f=session(p,0);
    for(let i=0;i<240;i++)m=f(0,{brake:1});
    assert.ok(m.speed< -10&&m.gear===-1&&m.wheels.every(w=>w.omega<0));
    const reverse=m.speed;
    for(let i=0;i<60;i++)m=f(.5,{brake:1});
    assert.ok(m.yaw>0);
    results.push({id,hundred,t,coast:high,stops,reverse});
  });
  test(p.name+' lane change, slip, recovery, barrier and uneven contact',()=>{
    const data=results.find(r=>r.id===id);
    let f=session(p,120),m;
    const phase=id==='bugatti'?60:55;
    for(let i=0;i<300;i++)m=f(i<phase?1:i<2*phase?-1:0);
    assert.ok(m.lane>3.25&&m.lane<4.1&&Math.abs(m.yawRate)<.01);
    data.lane=m.lane;
    f=session(p,200);
    let peak=0;
    for(let i=0;i<100;i++){m=f(1);peak=Math.max(peak,Math.abs(m.ay)/9.81)}
    assert.ok(peak>.45&&m.lane>0&&m.speed>145);
    data.peak=peak;
    f=session(p,80);
    let side=0,locked=false;
    for(let i=0;i<240;i++){
      m=f(i<43?1:i<100?-1:0,{handbrake:i<36});
      side=Math.max(side,Math.abs(m.v));
      locked||=m.wheels[2].slip<-.9;
    }
    assert.ok(locked&&side>1&&Math.abs(m.v)<.1&&Math.abs(m.yawRate)<.01);
    assert.ok(m.speed>55&&Math.abs(m.wheels[2].slip)<.01);
    data.slide=side;data.recovered=Math.abs(m.v);
    f=session(p,125,3.6,1,{});let hits=0;
    for(let i=0;i<240;i++){
      m=f(hits?0:1);
      if(m.wall){hits++;assert.ok(m.collision.magnitude>0)}
      const reach=m.profile.halfWidth*Math.abs(Math.cos(m.yaw))+m.profile.halfLength*Math.abs(Math.sin(m.yaw));
      assert.ok(m.lane+reach<=FACE+1e-8);
    }
    assert.ok(hits>=1&&m.speed>75&&m.speed<125);
    data.barrier=m.speed;
    f=session(p,50,0,1,{...pad,contact:(s,x)=>x>0&&s>4&&s<5?-.23:x<0&&s>7&&s<8?.025:0});
    let air=false,stroke=0;
    for(let i=0;i<360;i++){
      m=f();
      const [left,right]=m.wheels;
      stroke=Math.max(stroke,left.compression);
      if(!right.contact){air=true;assert.equal(right.fx**2+right.fy**2,0)}
    }
    assert.ok(air&&stroke>.015&&m.wheels.every(w=>w.contact)&&Math.abs(m.body.rise)<.01);
    data.stroke=stroke*1000;
  });
  test(p.name+' takes the median opening and travels back down the return road',()=>{
    const sim=createSimulation({route:route(12)},{physics:p},weather,{step(){}},tune,options);
    sim.reset(15,650);
    let m;
    for(let i=0;i<1500;i++){
      m=sim.advance(dt,{steer:id==='bugatti'?-.49:-.41,gas:(m?.speed??15)<15?.13:0}).motion;
      assert.equal(m.wall,0);
      if(m.yaw>=Math.PI)break;
    }
    assert.ok(m.yaw>=Math.PI&&Math.abs(m.lane+DIVIDE)<1&&m.travel<0);
    results.find(r=>r.id===id).turn=-m.lane;
  });
}

test('independent collision bodies conserve momentum while friction and restitution dissipate energy',()=>{
  const a={mass:1995,inertia:3490,x:1,z:35,rx:.5,rz:2,yaw:0};
  const b={mass:1750,inertia:2980,x:0,z:17,rx:0,rz:-2,yaw:0};
  const momentum=k=>a.mass*a[k]+b.mass*b[k];
  const energy=()=>[a,b].reduce((n,q)=>n+q.mass*(q.x*q.x+q.z*q.z)+q.inertia*q.yaw**2,0);
  const x=momentum('x'),z=momentum('z'),before=energy();
  const j=resolveImpact(a,b,{x:0,z:-1});
  assert.ok(Math.abs(momentum('x')-x)<1e-8&&Math.abs(momentum('z')-z)<1e-8);
  assert.ok(energy()<before&&a.yaw!==0&&b.z>17);
  console.log('Impact N s, final km/h',j.magnitude,a.z*3.6,b.z*3.6);
  console.log('Measurements',JSON.stringify(results));
});
test('opposing flow, predictive crossing conflicts and reaction distance',()=>{
  const cars=Array.from({length:26},(_,i)=>({oncoming:true,type:i%9,width:models[i%9][1],length:models[i%9][2]}));
  const run=createRun(46,cars,route(2));
  for(let i=0;i<120;i++)run.step(dt,i*.2,86,0,0,{halfWidth:1,halfLength:2.4},.1);
  assert.ok(cars.some(d=>d.active&&d.ahead>0&&d.ahead<200&&d.prevAhead>d.ahead&&d.lane< -16));
  for(const d of cars.filter(c=>c.active)){
    assert.ok(Number.isFinite(d.ahead+d.lane+d.prevLane+d.prevAhead+d.yaw+d.prevYaw));
    assert.ok(Math.abs(d.lane+DIVIDE)<=3.61);
  }
  assert.ok(stoppingDistance(30,6,.5)>stoppingDistance(30,9,.3));
  const crossing=conflict({speed:72,lane:0,ahead:0},{speed:-72,lane:5,ahead:40,lateral:-5},2);
  assert.equal(crossing.time,1);assert.equal(crossing.distance,0);
});
test('terrain noise repeats on revisits and disks cannot overlap across a chunk seam',()=>{
  const grid=scatterGrid(64);
  assert.ok(grid(0,8,3)&&!grid(2,8,1)&&grid(5,8,1)&&!grid(100,63,2));
  assert.equal(perlin(-355.4,2.1),perlin(-355.4,2.1));
  assert.ok(Math.abs(perlin(-1.0001,3)-perlin(-.9999,3))<.001);
});
test('driver inputs track the bends over seven kilometres without an automatic steering target',()=>{
  const path=route(12),sim=createSimulation({route:path},{physics:profiles.gtr},weather,{step(){}},tune,options);
  sim.reset(200);
  let m,max=0;
  for(let i=0;i<8100;i++){
    m=sim.advance(1/60,{gas:(m?.speed??200)<200?.6:0,steer:pilot(path,m)}).motion;
    max=Math.max(max,Math.abs(m.lane));
  }
  assert.ok(m.s>7000&&max<1.5,'travel '+m.s+' deviation '+max);
  console.log('Highway m, max deviation m',m.s,max);
});
