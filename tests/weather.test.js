import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createClimate,handling,chooseWeather,conditions,weights} from '../src/climate.js';
import {random,route} from '../src/route.js';

test('automatic schedule stays seeded, gradual and biome compatible',()=>{
  const seen=new Set();
  for(let seed=0;seed<20;seed++){
    const a=createClimate(seed), b=createClimate(seed), path=route(seed);
    assert.ok(a.remaining>=30&&a.remaining<=90);
    for(let i=0;i<36000;i++){
      const zone=path.zone(i*1.9);
      const before=a.value.grip,previous=a.remaining;
      const w=a.update(.05,zone);
      assert.equal(w.name,b.update(.05,zone).name);
      assert.equal(w.gust,b.value.gust);
      assert.ok(weights[zone.t<.5?zone.a.id:zone.b.id][a.target]>0);
      assert.ok(Math.abs(w.grip-before)<.004);
      if(a.remaining>previous)assert.ok(a.remaining>=30&&a.remaining<=90);
      seen.add(w.name);
    }
  }
  assert.equal(seen.size,conditions.length);
});
test('every weather preset reaches its target and preserves emergency control',()=>{
  const a=createClimate(82), r=route(0);
  for(let i=0;i<conditions.length;i++){
    a.override(i);
    for(let f=0;f<145;f++)a.update(.05,r.zone(0));
    const w=a.value;
    assert.equal(w.name,conditions[i].name);
    assert.ok(Math.abs(w.grip-conditions[i].grip)<1e-6);
    assert.equal(handling(w,150,0,[],0).steer,0);
    const car={userData:{ahead:50,lane:0,speed:35}};
    const closing=handling(w,150,0,[car],1);
    assert.equal(closing.grip,w.grip);
    assert.equal(closing.braking,w.brake);
    assert.equal(closing.response,w.response);
    assert.ok(closing.steer>.8);
    const open=handling(w,150,0,[],-1);
    assert.ok(open.steer<-.6&&open.braking>=.66);
  }
});
test('probability table never chooses an excluded state',()=>{
  const rng=random(5214);
  for(let zone=0;zone<weights.length;zone++){
    for(let i=0;i<1000;i++){
      const last=i%conditions.length,choice=chooseWeather(zone,last,rng);
      assert.ok(weights[zone][choice]>0);
      assert.notEqual(choice,last);
    }
  }
});
