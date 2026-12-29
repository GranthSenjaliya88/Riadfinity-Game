import test from 'node:test';
import assert from 'node:assert/strict';
import {route, seedNumber, REGION, LENGTH, STEP} from '../src/route.js';

test('each seed reproduces its layout and includes all seven environments',()=>{
  const a=route(seedNumber('alpine')), b=route(seedNumber('alpine'));
  assert.deepEqual(a.order,b.order);
  assert.equal(new Set(a.order).size,7);
  assert.notEqual(a.x(0),route(seedNumber('another route')).x(0));
  for(let s=-LENGTH;s<REGION*7;s+=STEP){
    assert.equal(a.x(s),b.x(s));
    assert.equal(a.y(s),b.y(s));
    assert.equal(a.height(s,-34),b.height(s,-34));
    assert.equal(a.height(s,50),b.height(s,50));
  }
});

test('grades, heading and road interpolation stay bounded over long distances',()=>{
  let maxGrade=0,maxTurn=0,maxError=0,count=0;
  for(let n=0;n<128;n++){
    const r=route(seedNumber('road'+n));
    for(const base of [0,1e6,1e9]){
      for(let d=0;d<=7*REGION;d+=STEP){
        const s=base+d;
        maxGrade=Math.max(maxGrade,Math.abs(r.y(s+1)-r.y(s)));
        maxTurn=Math.max(maxTurn,Math.abs(r.yaw(s+1)-r.yaw(s)));
        maxError=Math.max(maxError,Math.abs((r.y(s)+r.y(s+STEP))/2-r.y(s+STEP/2)));
        count++;
      }
    }
  }
  assert.ok(maxGrade<=.055);
  assert.ok(maxTurn<.0036);
  assert.ok(maxError<.00025);
  console.log({count,maxGrade,maxTurn,maxError});
});

test('chunk boundaries have identical endpoints and blend continuously',()=>{
  assert.equal(LENGTH%STEP,0);
  for(let seed=0;seed<16;seed++){
    const r=route(seed);
    for(let i=-1;i<2*REGION*7/LENGTH;i++){
      const end=i*LENGTH+LENGTH, start=(i+1)*LENGTH;
      assert.equal(r.x(end),r.x(start));
      assert.equal(r.y(end),r.y(start));
      const prev=r.zone(start-.0001),next=r.zone(start);
      for(let id=0;id<7;id++)assert.ok(Math.abs(prev.weight(id)-next.weight(id))<.000001);
      for(const u of [-100,-12,-7,7,12,100]){
        assert.ok(Math.abs(r.height(start-.0001,u)-r.height(start,u))<.001);
      }
    }
  }
});
