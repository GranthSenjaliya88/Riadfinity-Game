import test from 'node:test';
import assert from 'node:assert/strict';
import {createRun,models,fleetTypes,hazards} from '../src/survival.js';
import {box,sweep} from '../src/collider.js';

const bounds={halfWidth:1.06,halfLength:2.45};
function car(type){
  const [,width,length]=models[type];
  return {width,length,type};
}
test('swept contact includes vehicle length and glancing impacts',()=>{
  function intersects(x,z,endX,endZ,w,l){
    const shape=box(w/2,l/2),origin={x:0,z:0,h:0};
    return sweep(shape,{x,z,h:0},{x:endX,z:endZ,h:0},shape,origin,origin).touch;
  }
  assert.ok(intersects(0,8,0,6,2,7.75));
  assert.ok(!intersects(0,8,0,6,2,4.3));
  assert.ok(intersects(2.1,3.8,1.9,4.1,2,4));
  assert.ok(!intersects(2.1,4,1.9,4.2,2,4));
});
test('the flyover isolates collisions and pass rewards, then restores highway contact',()=>{
  const d=car(1),run=createRun(2,[d]);
  const event=run.event;
  event.at=224;
  event.lane=0;
  d.ahead=5;
  d.speed=45;
  d.wait=20;
  for(let i=0;i<15;i++){
    const result=run.step(.05,220+i,120,0,0,bounds,0,{onRamp:true});
    assert.equal(result.impact,0);
  }
  assert.ok(d.ahead< -5);
  assert.equal(event.hit,false);
  assert.equal(run.stats.coins,0);
  assert.equal(run.stats.health,100);
  d.ahead=3;
  assert.ok(run.step(.05,370,75,0,0,bounds,0,{onRamp:false}).impact>0);
});
test('a car alongside the descending ramp occupies the merge gap without hitting the player',()=>{
  const carLeft=car(0),run=createRun(1,[carLeft]);
  carLeft.lane=carLeft.to=carLeft.from=-3.6;
  carLeft.wait=10;
  carLeft.ahead=1;
  const motion={ramp:{side:-1,dist:118},onRamp:true};
  const update=()=>run.step(.05,342,75,-7.7,-7.7,bounds,0,motion);
  assert.ok(update().mergeBusy);
  carLeft.ahead=40;
  assert.equal(update().mergeBusy,false);
  assert.equal(run.stats.health,100);
});
test('rewards are granted once and hits never count as passes',()=>{
  for(const [lane,bonus,coins] of [[3.6,50,1],[2.25,175,4],[0,0,0]]){
    const c=car(0),run=createRun(1,[c]);
    c.ahead=6;
    for(let i=0;i<19;i++)run.step(.05,(i+1)*2,144,lane,lane,bounds,0);
    assert.equal(run.stats.score,38+bonus);
    assert.equal(run.stats.coins,coins);
    assert.equal(run.stats.passes,coins?1:0);
    assert.equal(run.stats.health===100,!!coins);
  }
});
test('minor collisions slow the player, severe ones end survival',()=>{
  const run=createRun(7,[]);
  const e=run.event;
  e.type=1;
  const hit=run.step(.05,e.at,30,e.lane,e.lane,bounds,0);
  assert.ok(hit.speed<30&&run.stats.health>0&&run.stats.health<100);
  const hp=run.stats.health;
  run.step(.05,e.at+.2,30,e.lane,e.lane,bounds,0);
  assert.equal(run.stats.health,hp);
  const lethal=createRun(7,[]);
  lethal.event.type=1;
  lethal.step(.05,lethal.event.at,150,e.lane,e.lane,bounds,0);
  assert.equal(lethal.stats.health,0);
});
test('seeded traffic respects obstacles, changing density, following gaps and merge speeds',()=>{
  const seen=new Set(),personalities=new Set();
  let count=0,sparse=100,dense=0,merges=0;
  for(let seed=0;seed<12;seed++){
    const cars=fleetTypes.map(car),run=createRun(seed,cars);
    // Isolate autonomous traffic by placing the probe outside the carriageway.
    for(let frame=1;frame<=8500;frame++){
      const e=run.step(.05,frame*2,144,12,12,bounds,frame%1200<600?0:1).event;
      if(Math.abs(e.ahead)<1){seen.add(e.type);count++;assert.notEqual(e.lane,e.safe);}
      let visible=0;
      for(let i=0;i<cars.length;i++){
        const c=cars[i];
        if(!c.active)continue;
        personalities.add(c.personality);
        if(c.ahead>=0&&c.ahead<450)visible++;
        if(c.signal)merges++;
        assert.ok(Math.abs(c.lane-c.prevLane)<.12);
        assert.ok(c.speed>=0&&Number.isFinite(c.ahead));
        if(Math.abs(c.ahead-e.ahead)<(e.length+c.length)/2)
          assert.ok(Math.abs(c.lane-e.lane)>(c.width+e.width)/2);
        for(let j=i+1;j<cars.length;j++){
          const b=cars[j];
          if(!b.active||Math.abs(b.lane-c.lane)>(b.width+c.width)/2)continue;
          assert.ok(Math.abs(c.ahead-b.ahead)>=(c.length+b.length)/2+1);
        }
      }
      sparse=Math.min(sparse,visible);dense=Math.max(dense,visible);
    }
  }
  assert.ok(merges>1000&&count>180&&dense>=25&&sparse<=5);
  assert.equal(seen.size,hazards.length);
  assert.deepEqual(personalities,new Set(['cautious','normal','confident','impatient','aggressive']));
});
test('opening fleet contains all nine designs and leaves an immediate passing lane',()=>{
  for(let seed=0;seed<100;seed++){
    const cars=fleetTypes.map(car),run=createRun(seed,cars);
    const visible=cars.filter(d=>d.active&&d.ahead<450);
    assert.ok(visible.length>=14);
    assert.equal(visible[0].ahead,31);
    assert.equal(visible[0].lane,0);
    assert.ok(visible.every(d=>d.ahead>=120||Math.abs(d.lane-run.event.safe)>=3.6));
    assert.equal(new Set(visible.map(d=>d.type)).size,models.length);
  }
});
test('slower lead car triggers a signalled overtake only when the adjacent lanes are clear',()=>{
  for(const blocked of [true,false]){
    const cars=[car(1),car(0),car(1),car(2)];
    const run=createRun(95,cars);
    for(const [i,d] of cars.entries()){
      d.lane=d.to=d.from=[0,0,-3.6,3.6][i];
      d.ahead=[20,45,blocked?18:155,blocked?22:175][i];
      d.speed=d.cruise=i===1?48:86;
      if(i)d.wait=20;
    }
    run.step(.05,0,0,0,0,bounds,0);
    assert.equal(cars[0].signal,blocked?0:-1);
    assert.equal(cars[0].lane,0);
    for(let i=0;i<35;i++)run.step(.05,0,0,0,0,bounds,0);
    if(!blocked)assert.ok(cars[0].lane<0);
    else assert.ok(cars[0].speed<80);
  }
});
test('traffic brakes for a stopped player instead of driving through them',()=>{
  const d=car(1),run=createRun(4,[d]);
  d.ahead=-43;d.speed=75;d.wait=20;
  for(let i=0;i<160;i++)run.step(.05,0,0,0,0,bounds,0);
  assert.ok(d.speed<1&&d.ahead< -5);
  assert.equal(run.stats.health,100);
});
test('high-speed collisions transfer momentum, keep the other car and block duplicate rewards',()=>{
  const d=car(1),run=createRun(1,[d]);
  d.ahead=6;d.speed=58;
  const r=run.step(.05,3.33,240,0,0,bounds,0);
  assert.ok(r.speed<160&&r.speed>50&&d.speed>100&&d.ahead>4);
  assert.equal(run.stats.health,0);
  assert.equal(run.stats.passes,0);
});
test('glancing contact produces a lateral impulse without deleting traffic',()=>{
  const d=car(2),run=createRun(1,[d]);
  d.ahead=1;
  const r=run.step(.05,1,72,2.15,1.94,bounds,0,{lateral:-4.2});
  assert.ok(r.kick>0&&r.lane>1.94&&d.active&&d.lane<0);
  assert.ok(run.stats.health>0&&run.stats.health<100);
});
