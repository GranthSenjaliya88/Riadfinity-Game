import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriving} from '../src/driving.js';
import {createRun,models,fleetTypes} from '../src/survival.js';

const tune={gas:30,brake:55,top:150,turn:1};
const options={sensitivity:100,auto:true};
const grip={throttle:1,braking:1,steer:1};
const bounds={halfWidth:1,halfLength:2.45};
test('braking overrides throttle and steering cannot slide a stopped car',()=>{
  const drive=createDriving();
  const both={brake:true,gas:true};
  const stopped=drive.step(.05,1,2,both,grip,tune,options,0);
  assert.equal(stopped.speed,0);
  assert.equal(stopped.lane,2);
  assert.equal(stopped.steer,0);
});

test('driver counter-steering finishes a lane change consistently at 30, 60 and 120 Hz',()=>{
  let reference;
  for(const hz of [30,60,120]){
    const drive=createDriving();
    let car={speed:75,lane:0},s=0;
    for(let i=0;i<hz*2;i++){
      car=drive.step(1/hz,car.speed,car.lane,{}, {...grip,steer:i*30<hz*17?1:i*30<hz*35?-1:0},tune,options,0,s);
      s+=car.travel;
      if(i===hz/2)assert.ok(car.yaw<0);
    }
    reference??=car.lane;
    assert.ok(Math.abs(car.lane-reference)<1e-8);
    assert.ok(Math.abs(car.lane-3.6)<.35);
    assert.ok(Math.abs(car.steer)<.015&&Math.abs(car.lateral)<.15);
    assert.ok(Math.abs(car.speed-75)<.5);
  }
});

test('grade, weather and power curve affect acceleration',()=>{
  const gas=(speed,grade,throttle=1)=>createDriving().step(.05,speed,0,{gas:true},{...grip,throttle},tune,options,grade).speed-speed;
  assert.ok(gas(65,.05)<gas(65,-.05));
  assert.ok(gas(65,0,.8)<gas(65,0));
  assert.ok(gas(65,0)>gas(130,0));
});

test('opening traffic keeps rolling and signals before steering',()=>{
  const cars=fleetTypes.map(type=>({type,width:models[type][1],length:models[type][2]}));
  const run=createRun(1,cars);
  let warned=false,turns=0;
  const signals=new Map();
  for(let i=1;i<=300;i++){
    const lane=run.event.safe;
    run.step(.05,i*2,144,lane,lane,bounds,0);
    for(const d of cars){
      if(!d.active)continue;
      assert.ok(d.speed>=0);
      if(d.ahead>0&&d.ahead<100&&i<80)assert.ok(d.speed>30);
      if(d.signal&&!d.yaw)signals.set(d,d.signal);
      if(Math.abs(d.yaw)>.01&&!d.crashed){
        assert.equal(d.signal,-Math.sign(d.yaw));
        if(signals.get(d)===d.signal)warned=true;
        turns++;
      }
    }
  }
  assert.ok(warned&&turns>0);
});

test('brake lights release after traffic settles to a lower speed',()=>{
  const car={type:0,width:1.72,length:3.7};
  const run=createRun(2,[car]);
  const lane=run.event.safe;
  for(let i=0;i<8;i++)run.step(.05,0,0,lane,lane,bounds,1);
  assert.ok(car.braking);
  for(let i=0;i<140;i++)run.step(.05,0,0,lane,lane,bounds,1);
  assert.equal(car.braking,false);
});
