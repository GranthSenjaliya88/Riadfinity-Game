import test from 'node:test';
import assert from 'node:assert/strict';
import {createRun,models,hazards,intersects} from '../src/survival.js';

const bounds={halfWidth:1.06,halfLength:2.45};
function car(type){
  const [,width,length]=models[type];
  return {width,length,type};
}
test('swept contact includes vehicle length and glancing impacts',()=>{
  assert.ok(intersects(0,8,0,6,2,7.75));
  assert.ok(!intersects(0,8,0,6,2,4.3));
  assert.ok(intersects(2.1,3.8,1.9,4.1,2,4));
  assert.ok(!intersects(2.1,4,1.9,4.2,2,4));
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
test('seeded roads keep a clear route, safe following gaps and gradual lane changes',()=>{
  const seen=new Set();
  let count=0;
  for(let seed=0;seed<20;seed++){
    const cars=Array.from({length:9},(_,i)=>car(i%6));
    const run=createRun(seed,cars);
    let lane=run.event.safe,prior=lane,at=run.event.at;
    for(let frame=1;frame<=8500;frame++){
      const s=frame*2,prev=lane;
      // Cross during a clear interval in the central stretch.
      if(at!==run.event.at){prior=lane;at=run.event.at;}
      if(lane!==run.event.safe&&s>at-498&&s<at-290){
        const clear=cars.every(c=>c.ahead< -4||c.ahead>62);
        if(clear||lane!==prior)lane+=Math.sign(run.event.safe-lane)*Math.min(.235,Math.abs(run.event.safe-lane));
      }
      const last=cars.map(c=>[c,c.lane,c.ahead]);
      const result=run.step(.05,s,144,prev,lane,bounds,frame%1200<600?0:1);
      for(const [c,x,z] of last)if(z<440&&c.ahead<440)assert.ok(Math.abs(x-c.lane)<.12);
      const e=result.event;
      if(Math.abs(e.ahead)<1){
        seen.add(e.type);count++;
        assert.notEqual(e.lane,e.safe);
        assert.ok(!e.hit,JSON.stringify({seed,s,lane,e}));
        assert.equal(lane,e.safe);
      }
      for(const c of cars){
        const gap=Math.abs(c.ahead-e.ahead);
        if(gap<15){
          assert.ok(Math.abs(c.lane-e.lane)>(c.width+e.width)/2);
          assert.ok(Math.abs(c.lane-e.safe)>bounds.halfWidth+c.width/2);
        }
      }
      const sorted=cars.map(c=>c.ahead).sort((a,b)=>a-b);
      for(let j=1;j<sorted.length;j++)assert.ok(sorted[j]-sorted[j-1]>=76.99);
    }
    assert.equal(run.stats.health,100);
  }
  assert.equal(seen.size,hazards.length);
  assert.ok(count>300);
});
