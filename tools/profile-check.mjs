import assert from 'node:assert/strict';
import {profiles} from '../src/vehicle-profiles.js';
import {createDriving} from '../src/driving.js';
import {STEP_SECONDS as dt} from '../src/dynamics.js';
import {createSimulation} from '../src/simulation.js';
import {route} from '../src/route.js';

const tune={gas:30,brake:55,turn:1,top:240};
const options={sensitivity:100,auto:false};
const round=x=>Math.round(x*100)/100;
const results=[];
for(const profile of Object.values(profiles)){
  function setup(speed,grip=1){
    const drive=createDriving(profile);
    drive.reset({},speed);
    let motion={speed,lane:0},s=0;
    return (keys={},steer=0)=>{
      motion=drive.step(dt,motion.speed,motion.lane,keys,{steer,grip,throttle:1,braking:1},tune,options,0,s);
      s+=motion.travel;
      assert.ok(Number.isFinite(s+motion.yaw+motion.body.roll+motion.rpm));
      return {...motion,s};
    };
  }
  function sprint(from,to){
    if(to>profile.top)return null;
    const step=setup(from);
    for(let i=1;i<=120*90;i++)if(step({gas:true}).speed>=to)return round(i*dt);
    return null;
  }
  function brake(grip){
    const step=setup(100,grip);
    for(let i=0;i<2000;i++){
      const m=step({brake:true});
      if(m.speed===0)return round(m.s);
    }
    assert.fail(profile.name+' failed to stop');
  }
  function steering(grip){
    const step=setup(100,grip);
    let roll=0,m;
    // Test driver supplies the correction that used to be hidden in the rack.
    for(let i=0;i<720;i++){
      const target=1.8*(1-Math.cos(Math.PI*Math.min(1,(i*dt+.5)/2.55)));
      const correction=!m?0:profile.mass>8000?
        .24*(target-m.lane)-.09*m.lateral+8*m.yaw-2.1*m.yawRate:
        .34*(target-m.lane)-.24*m.lateral+1.1*m.yaw-.28*m.yawRate;
      m=step({},Math.min(1,Math.max(-1,correction)));
      roll=Math.max(roll,Math.abs(m.body.roll)*180/Math.PI);
      assert.equal(m.wall,0,profile.name+' wall contact in lane change');
    }
    assert.ok(Math.abs(m.lane-3.6)<.5&&Math.abs(m.lateral)<.6,profile.name+' did not settle');
    return {roll:round(roll),lane:round(m.lane)};
  }
  function replay(hz){
    const weather={value:{},step:(dt,s,v,steer)=>({steer,grip:1,throttle:1,braking:1})};
    const sim=createSimulation({route:route(3)},{physics:profile},weather,{step:()=>null},tune,options);
    sim.reset(65);
    let motion;
    for(let i=0;i<4*hz;i++){
      motion=sim.advance(1/hz,{gas:i<hz*2,steer:i<hz/2?1:i<hz?-1:0}).motion;
    }
    return [motion.s,motion.lane,motion.speed,motion.angle,motion.body.roll];
  }
  assert.deepEqual(replay(30),replay(60));
  assert.deepEqual(replay(60),replay(90));
  assert.deepEqual(replay(90),replay(120));
  const reverse=setup(0);
  let m;
  for(let i=0;i<240;i++)m=reverse({brake:true});
  assert.ok(m.speed<0&&m.reverse);
  const dry=brake(1),wet=brake(.65);
  assert.ok(wet>dry);
  const lock=setup(0);
  for(let i=0;i<240;i++)m=lock({},1);
  results.push({profile:profile.name,'0-100':sprint(0,100),'0-200':sprint(0,200),'80-120':sprint(80,120),
    dry,wet,radius:round(profile.wheelbase/Math.tan(m.angle)),...steering(1),wetLane:steering(.65).lane});
}
console.table(results);
