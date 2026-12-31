import {pilot} from './test-driver.js';
import {FACE,railOnLayer,sections} from '../src/barriers.js';
import {box} from '../src/collider.js';
import {profiles} from '../src/vehicle-profiles.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createSimulation} from '../src/simulation.js';
import {createDriving} from '../src/driving.js';
import {route,seedNumber,STEP} from '../src/route.js';
import {tuning} from '../src/progress.js';
import {crossing,FORK,junction,rampPavement} from '../src/interchange.js';
import {STEP_SECONDS as dt,surface} from '../src/dynamics.js';

const stock={speed:0,handling:0,acceleration:0,braking:0,durability:0};
const settings={sensitivity:100,auto:false};
const control={throttle:1,braking:1,steer:0,grip:1};
test('every garage braking level shortens the stop without exceeding the tire limit',()=>{
  for(const grip of [1,.65]){
    let last=Infinity;
    for(let braking=0;braking<=5;braking++){
      const tune=tuning({...stock,braking});
      const drive=createDriving();
      drive.reset({},100);
      let speed=100,distance=0;
      for(let i=0;i<960&&speed>0;i++){
        const m=drive.step(dt,speed,0,{brake:true},{...control,grip},tune,settings);
        speed=m.speed;distance+=m.travel;
        for(const w of m.wheels)assert.ok(Math.hypot(w.fx,w.fy)<=m.grip*w.load+.001);
      }
      assert.equal(speed,0);
      assert.ok(distance<last);
      last=distance;
    }
  }
});
test('each speed upgrade improves sustained speed with the stock engine',()=>{
  let previous=230;
  for(let level=0;level<=5;level++){
    const tune=tuning({...stock,speed:level});
    const drive=createDriving();
    drive.reset({},225);
    let speed=225;
    for(let i=0;i<7200;i++){
      speed=drive.step(dt,speed,0,{gas:true},control,tune,settings).speed;
    }
    assert.ok(speed>previous+4&&speed<=tune.top);
    previous=speed;
  }
});
test('fixed simulation and interpolated wheel poses agree at 30, 60, 90, 120 and 144 Hz',()=>{
  let reference;
  for(const hz of [30,60,90,120,144]){
    let ticks=0;
    const weather={value:{},step(dt,s,speed,steer){return {...control,steer}}};
    const traffic={step(){ticks++;return null}};
    const sim=createSimulation({route:route(3)},{},weather,traffic,tuning(stock),settings);
    for(let run=0;run<2;run++){
      ticks=0;sim.reset(65);
      let frame;
      for(let i=0;i<hz*4;i++){
        frame=sim.advance(1/hz,{steer:i<hz/3?-1:i<2*hz/3?1:0,gas:true});
        if(frame){
          const {motion,render}=frame;
          assert.ok(render.s<=motion.s&&render.s>motion.s-1);
          assert.ok(render.wheels[0].spin>=motion.wheels[0].spin-1e-10);
          assert.ok(Number.isFinite(render.body.roll));
          assert.ok(render.rpm>0&&render.throttle>=0&&render.throttle<=1);
          assert.equal(render.gear,motion.gear);
          assert.equal(render.reverse,motion.reverse);
        }
      }
      assert.equal(ticks,480);
      reference??=frame.motion.s;
      assert.ok(Math.abs(reference-frame.motion.s)<.00001);
      assert.ok(Math.abs(frame.motion.lane)<FACE-frame.motion.profile.halfWidth&&frame.motion.chassis.length()>.999);
    }
  }
});
test('guardrail impacts dissipate speed and allow steering back onto the road',()=>{
  const drive=createDriving();
  drive.reset({},125);
  let m={speed:125,lane:3.6},hits=0;
  for(let i=0;i<500;i++){
    const key=hits?i>=200&&i<252?-1:i>=252&&i<304?1:0:1;
    m=drive.step(dt,m.speed,m.lane,{}, {...control,steer:key},tuning(stock),settings);
    if(m.wall)hits++;
    const reach=m.profile.halfWidth*Math.abs(Math.cos(m.yaw))+m.profile.halfLength*Math.abs(Math.sin(m.yaw));
    assert.ok(Math.abs(m.lane)+reach<=FACE+1e-8);
  }
  assert.equal(hits,1);
  assert.ok(m.speed>80&&m.speed<117&&Math.abs(m.lane)<4);
});
test('both slip roads join the shoulder flush and keep the solid stripe aligned through the taper',()=>{
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
  for(const seed of [0,12,42,183]){
    const path=route(seed);
    for(const dir of [-1,1])for(let dist=dir<0?170:194;dist>=0;dist-=2){
      const s=224+dir*dist,ramp=junction(path,s);
      const row=rampPavement(ramp);
      const left=row[0][0],right=row.at(-1)[0];
      near(right-left,ramp.width);
      for(let i=1;i<row.length;i++)assert.ok(row[i][0]>=row[i-1][0]-1e-8);
      const side=ramp.side,inner=side>0?left:right,outer=side>0?right:left;
      if(dist===ramp.end)near(outer,path.x(s)+side*7);
      if(!dist)near(ramp.x,path.x(224));
      if(dist>68&&Math.abs(inner-path.x(s))<=7){
        near(inner,path.x(s)+side*ramp.shoulder);
        near(ramp.y,path.y(s)+.04+surface(s,side*ramp.shoulder));
      }
      // The motorway texture's 15 cm stripe is centred at 5.4 m.
      if(ramp.width>=.56){
        const [a,b]=side>0?row.slice(-2):[row[1],row[0]];
        near(Math.abs(b[0]-a[0]),b[1]-a[1]);
        near(b[1]-5.4,.26);
      }
    }
  }
});
test('steering onto the ramp takes the car over traffic and back into the left lane',()=>{
  for(const grip of [.62,1])for(const seed of [0,12,183]){
    const weather={value:{},step(dt,s,v,steer){return {...control,grip,steer}}};
    const routeForTest=route(seed);
    const sim=createSimulation({route:routeForTest},{},weather,{step(){}},tuning(stock),{...settings,auto:true});
    for(const exit of [true,false]){
      sim.reset(65);
      let s=0,previous,top=0;
      for(let i=0;i<1800&&s<425;i++){
        const steer=pilot(routeForTest,previous,exit);
        const {motion:m,render}=sim.advance(1/60,{steer});
        s=m.s;
        assert.ok(Number.isFinite(render.grade+render.roadYaw+render.lift));
        assert.equal(m.wall,0);
        if(previous){
          assert.ok(Math.abs(m.lane-previous.lane)<.3);
          assert.ok(Math.abs(m.lift-previous.lift)<.1);
        }
        if(s>105&&s<343)assert.equal(m.onRamp,exit);
        if(s>220&&s<228&&exit)assert.ok(m.lift>7&&Math.abs(m.lane)<2);
        top=Math.max(top,m.lift);
        previous=m;
      }
      assert.ok(s>=425);
      assert.equal(previous.onRamp,false);
      assert.equal(previous.lift,0);
      assert.ok(exit?top>7&&Math.abs(previous.lane+3.6)<.7:top===0&&Math.abs(previous.lane)<.5);
    }
  }
});
test('flyover has two continuous edges from fork to merge and a joined highway divider',()=>{
  const path=route(seedNumber('try19'));
  for(const center of [224,224+7168]){
    for(let s=center-FORK;s<center+FORK;s+=STEP){
      const walls=sections(path,s).filter(r=>railOnLayer(r,true));
      assert.equal(walls.length,2);
      for(const [i,dir] of [-1,1].entries()){
        const wall=walls[i];
        for(const [z,x,w] of [[s,wall.x0,wall.w0],[s+STEP,wall.x1,wall.w1]]){
          const ramp=junction(path,z);
          assert.ok(Math.abs(x-dir*w-(ramp.x+dir*ramp.width/2))<1e-8);
        }
      }
      // Walk along the highway toward the tip at each end. The last
      // independent metal beam and the shared divider must actually meet.
      if(Math.abs(s+STEP/2-center)<90)continue;
      const side=s<center?1:-1;
      const end=s+side*STEP;
      if(end<center-FORK||end>=center+FORK)continue;
      const boundary=z=>sections(path,z).filter(r=>railOnLayer(r,false)&&side*(r.x0-path.x(z))>0)
        .sort((a,b)=>side*(a.x0-b.x0))[0];
      const a=boundary(s),b=boundary(end);
      const left=side>0?a:b,right=side>0?b:a;
      assert.ok(Math.abs(left.x1-right.x0)<=left.w1+right.w0+1e-8,'gap near '+s);
    }
  }
});
test('steering into the fork, merge and diagonal bridge seams keeps the car on its road',()=>{
  const path=route(seedNumber('try19'));
  const weather={value:{},step:(dt,s,v,steer)=>({...control,steer})};
  const car={physics:profiles.bugatti,geometry:{collider:box(.94,2.25)}};
  for(const debugColliders of [false,true]){
    const sim=createSimulation({route:path},car,weather,{step(){}},tuning(stock),
      {...settings,auto:true,debugColliders});
    for(const [start,lane,speed,turn,steer,finish,bridge] of [
      [90,7,75,104,-.7,148,true],
      [90,4.4,75,100,1,148,false],
      [316,junction(path,316).offset,75,323,1,344,true],
      [316,-3.6,75,321,-1,344,false],
      [170,junction(path,170).offset,150,180,1,300,true],
      [170,junction(path,170).offset,220,176,1,300,true]
    ]){
      sim.reset(speed,start,lane);
      let s=start,contact=false;
      for(let i=0;i<1200&&s<finish;i++){
        const m=sim.advance(dt,{steer:s>=turn?steer:0}).motion;
        s=m.s;
        contact||=m.contactEvents.some(e=>e.kind==='rail'&&e.state==='enter');
        if(!m.ramp?.split)continue;
        assert.equal(m.onRamp,bridge,'wrong road at '+s);
        const r=junction(path,s);
        assert.ok(bridge?Math.abs(m.lane-r.offset)<r.width/2:Math.abs(m.lane)<FACE,
          'outside road at '+s+' m');
      }
      assert.ok(contact&&s>=finish,'expected scrape and forward progress from '+start);
    }
  }
});
test('seeded overpasses and slip roads meet their deck and stay within instancing budgets',()=>{
  for(let seed=0;seed<20;seed++){
    const path=route(seed);
    assert.ok(Math.abs(junction(path,218).y-path.y(224)-7.85)<.001);
    assert.equal(junction(path,218).y,junction(path,230).y);
    for(const base of [-7168,0,1e9])for(let i=0;i<112;i++){
      let blocks=0;
      const check=(...values)=>assert.ok(values.every(Number.isFinite));
      crossing(path,base+i*64,(...values)=>{blocks++;check(...values)},check,check);
      assert.ok(blocks<300);
    }
  }
});
