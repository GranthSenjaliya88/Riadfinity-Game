import assert from 'node:assert/strict';
import test from 'node:test';
import {impactHistory,replayFrame,worldContact} from '../src/impact-history.js';
import {box} from '../src/collider.js';
import {STEP_SECONDS as dt} from '../src/dynamics.js';
import {route} from '../src/route.js';
import {createSimulation} from '../src/simulation.js';

const shape=box(1,2);
const road={...route(7),x:()=>0,y:()=>0,yaw:()=>0,pitch:()=>0,curvature:()=>0,zone:()=>({a:{id:1}})};
const origin={x:0,z:0,h:0};
const event={state:'enter',kind:'vehicle',slot:0,time:.25,p:origin,q:{...origin,z:4},point:{x:0,z:2},
  normal:{x:0,z:-1},closing:12,depth:.075};
const controls={steer:0,braking:1,throttle:1,grip:1};
const tune={gas:30,turn:1,top:240,brake:55};
const weather={value:{},step:()=>controls};
test('substep replay keeps three seconds including a fast approach, even after the ring wraps',()=>{
  const tape=impactHistory(),data={collider:shape,active:true,yaw:0,lane:0};
  const traffic={traffic:[{userData:data}]};
  const m={lane:0,roadYaw:0,yaw:0,profile:{collider:shape}};
  for(let i=1;i<=900;i++){
    const offset=(i-479.25)*dt*55;
    m.s=100+offset;data.ahead=4-offset;
    m.contactEvents=i===480?[{...event,origin:100}]:i>480?[{...event,state:'stay'}]:[];
    tape.sample(i,m,road,traffic);
  }
  const c=tape.clip;
  assert.equal(c.time,479.25*dt);
  assert.equal(c.time-c.start,3);
  assert.ok(Math.abs(replayFrame(c,c.start).gap-165)<1e-7);
  assert.ok(Math.abs(replayFrame(c,c.time-.001).gap-.055)<1e-7);
  assert.equal(replayFrame(c,c.time).gap,0);
  assert.equal(c.point.z,102);
  assert.equal(c.frames.at(-1).cars[0].z,104);
  tape.reset();assert.equal(tape.clip,null);
});
test('world impact uses the recorded road frame, not the later camera pose',()=>{
  const hit=worldContact({...event,origin:91,frameYaw:Math.PI/2},road,99);
  assert.equal(hit.point.x,-2);assert.equal(hit.point.z,91);
  assert.equal(hit.normal.x,1);assert.ok(Math.abs(hit.normal.z)<1e-9);
});
test('entry effects share current player and traffic poses even above the physics frequency',()=>{
  let ticks=0;
  const traffic={step(dt,s,v,x,a,m){if(++ticks===2)m.contactEvents.push({...event})}};
  const sim=createSimulation({route:road},{},weather,traffic,tune,{auto:false,sensitivity:100});
  sim.reset(100);
  const first=sim.advance(2*dt,{steer:0});
  assert.equal(first.alpha,1);
  assert.equal(first.render.s,first.motion.s);
  assert.equal(first.motion.contactEvents[0].at,1.25*dt);
  assert.equal(sim.advance(.5*dt,{steer:0}).alpha,1);
  assert.ok(sim.advance(dt,{steer:0}).alpha<1);
});
