import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriving} from '../src/driving.js';
import {spec,STEP_SECONDS as dt} from '../src/dynamics.js';
import {route} from '../src/route.js';

const tune={gas:30,brake:55,turn:1,top:240};
function simulation(speed=0,grip=1){
  const driver=createDriving();
  driver.reset({},speed);
  let m={speed,lane:0},distance=0;
  return {run(n,steer=0,keys={},road){
    for(let i=0;i<n;i++){
      m=driver.step(dt,m.speed,m.lane,keys,{steer,grip,throttle:1,braking:1},tune,
        {sensitivity:100},road?.pitch(distance),distance,road?.curvature(distance));
      distance+=m.travel;
    }
    return m;
  },get distance(){return distance}};
}

test('both directions share one turn center, rears stay straight and the rack returns progressively',()=>{
  for(const side of [-1,1]){
    const sim=simulation();
    const {wheels,lane}=sim.run(140,side);
    const [inner,outer]=side<0?wheels:[wheels[1],wheels[0]];
    assert.ok(inner.angle*side>outer.angle*side&&outer.angle*side>0);
    assert.ok(Math.abs(Math.abs(inner.angle)*180/Math.PI-35)<.02);
    assert.ok(Math.abs(spec.wheelbase*(1/Math.tan(outer.angle)-1/Math.tan(inner.angle))-side*spec.frontTrack)<1e-6);
    for(const w of wheels.slice(2))assert.equal(w.angle,0);
    assert.equal(lane,0);
    assert.ok(Math.abs(sim.run(1).angle)>.3);
    assert.ok(Math.abs(sim.run(120).angle)<.001);
  }
});
test('tire speed uses each radius, corner path and signed travel, including brake-to-reverse',()=>{
  for(const speed of [20,120]){
    const {wheels}=simulation(speed).run(1);
    for(const w of wheels)assert.ok(Math.abs(w.spin+speed/3.6*dt/w.radius)<1e-9);
  }
  const car=simulation(8);
  const m=car.run(30,1);
  assert.ok(m.yaw<0&&m.lane>0&&m.wheels[0].omega>m.wheels[1].omega);
  const sim=simulation(10);
  assert.equal(sim.run(56,0,{brake:true}).speed,0);
  const reverse=sim.run(180,0,{brake:true});
  assert.ok(reverse.speed<0&&reverse.gear===-1&&reverse.wheels.every(w=>w.omega<0));
  assert.ok(sim.run(300,0,{gas:true}).speed>0);
});
test('sports car launch, shifts, drag and governor',()=>{
  const sim=simulation();
  let ticks=0,m;
  do{m=sim.run(1,0,{gas:true});ticks++;}while(m.speed<100&&ticks<1000);
  assert.ok(ticks*dt>5&&ticks*dt<7);
  assert.ok(m.gear>1&&m.rpm>3000);
  m=sim.run(5400,0,{gas:true});
  assert.ok(m.speed>235&&m.speed<=240&&m.gear===6&&Math.abs(m.lane)<.3);
  assert.ok(sim.run(120).speed<m.speed);
});
test('emergency braking, traction limits and rear handbrake slip',()=>{
  function stop(grip){
    const sim=simulation(100,grip);
    assert.ok(sim.run(48,0,{brake:true}).abs);
    for(let i=0;i<1000;i++)if(!sim.run(1,0,{brake:true}).speed)return sim.distance;
    assert.fail('did not stop');
  }
  const dry=stop(1),wet=stop(.65),snow=stop(.5);
  assert.ok(dry>32&&dry<42&&wet>dry*1.38&&snow>wet);
  assert.ok(simulation(20,.5).run(100,0,{gas:true}).tcs);
  const m=simulation(80).run(55,0,{handbrake:true});
  assert.ok(m.speed<80&&m.wheels[2].slip<-.9&&Math.abs(m.wheels[0].slip)<.005);
});
test('spring compression responds to road height, pitch and outside tire load',()=>{
  const gas=simulation().run(62,0,{gas:true}),brake=simulation(80).run(65,0,{brake:true});
  assert.ok(gas.body.pitch>.006&&gas.wheels[2].compression>0);
  assert.ok(brake.body.pitch<-.006&&brake.wheels[0].compression>0);
  for(const side of [-1,1]){
    const m=simulation(85).run(60,side),[l,r]=m.wheels;
    assert.ok((l.load-r.load)*side>0&&(l.compression-r.compression)*side>0);
    assert.ok(m.body.roll*side>0&&Math.abs(m.body.roll)<.05);
    assert.notEqual(l.road,r.road);
  }
});
test('high-speed release centres the rack and keeps the heading even in rain',()=>{
  for(const grip of [1,.65,.5]){
    const sim=simulation(225,grip);
    const turn=sim.run(24,-1);
    assert.ok(turn.yaw>0&&turn.lane<0&&Math.abs(turn.angle)<.02);
    const m=sim.run(120);
    assert.ok(m.speed>205&&m.lane< -1&&m.lane> -4);
    assert.ok(m.yaw>.035&&Math.abs(m.angle)<1e-5&&Math.abs(m.yawRate)<.02);
  }
});
test('road curvature alone does not steer the rack or straighten the chassis',()=>{
  const sim=simulation(100),road=route(12);
  const m=sim.run(180,0,{},road);
  assert.equal(m.angle,0);
  assert.ok(Math.abs(m.yaw+road.yaw(sim.distance)-road.yaw(0))<.002);
  assert.ok(Math.abs(m.lane)>.05);
});
