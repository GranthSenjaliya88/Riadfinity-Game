import {pilot} from './test-driver.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {read,save} from '../src/progress.js';
import {profiles,selectedPhysics} from '../src/vehicle-profiles.js';
import {createSimulation} from '../src/simulation.js';
import {route,seedNumber} from '../src/route.js';
import {createDriving} from '../src/driving.js';
import {STEP_SECONDS as dt} from '../src/dynamics.js';

const tune={top:240,gas:30,turn:1,brake:55};
const auto={sensitivity:100,auto:true};
test('garage physics follows the visual model unless a valid override is saved',t=>{
  let data='{"car":"gtr"}';
  globalThis.localStorage={getItem:k=>k==='roadfinity-progress-v1'?data:null,setItem:(_,v)=>{data=v}};
  t.after(()=>delete globalThis.localStorage);
  assert.equal(selectedPhysics(read()),profiles.gtr);
  save({...read(),handling:'truck'});
  assert.equal(selectedPhysics(read()),profiles.truck);
  save({...read(),handling:'unknown'});
  assert.equal(selectedPhysics(read()),profiles.gtr);
});
test('the same keyboard input produces different launch speeds and load-based roll',()=>{
  function run(car){
    const driver=createDriving(car);
    let m={speed:0,lane:0},roll=0;
    function step(gas,steer){
      m=driver.step(dt,m.speed,m.lane,{gas},{steer,grip:1,throttle:1,braking:1},tune,auto);
    }
    for(let i=0;i<360;i++)step(true,0);
    const launched=m.speed;
    driver.reset({},80);
    m={speed:80,lane:0};
    for(let i=0;i<90;i++){
      step(false,1);
      roll=Math.max(roll,m.body.roll);
    }
    return {launched,roll};
  }
  const [chiron,gtr,sedan,truck]=[profiles.bugatti,profiles.gtr,profiles.sedan,profiles.truck].map(run);
  assert.ok(chiron.launched>gtr.launched&&gtr.launched>sedan.launched&&sedan.launched>truck.launched);
  assert.ok(chiron.roll>0&&chiron.roll<gtr.roll&&gtr.roll<sedan.roll&&sedan.roll<truck.roll);
});
test('every profile can exit and merge without wall contact on a dry or slippery flyover',()=>{
  const world={route:route(seedNumber('alpine'))};
  for(const physics of Object.values(profiles))for(const grip of [1,.62]){
    const weather={value:{},step:(dt,s,v,steer)=>({steer,grip,throttle:1,braking:1,response:grip})};
    const sim=createSimulation(world,{physics},weather,{step(){}},tune,auto);
    sim.reset(65);
    let s=0,lane=0,height=0,prior;
    for(let i=0;i<2800&&s<440;i++){
      const {motion:m}=sim.advance(1/60,{steer:pilot(world.route,prior,true)});
      prior=m;
      s=m.s;lane=m.lane;height=Math.max(height,m.lift);
      assert.equal(m.wall,0,physics.name+' at '+s+' m');
    }
    assert.ok(height>7&&s>=440&&Math.abs(lane+3.6)<.5,physics.name);
  }
});
