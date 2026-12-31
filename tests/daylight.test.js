import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,daylight,formatTime} from '../src/daylight.js';
import {conditions} from '../src/climate.js';

test('twelve active minutes complete one cycle at different frame rates',()=>{
  for(const fps of [12,30,60]){
    let hour=8;
    const phases=new Set();
    for(let frame=0;frame<720*fps;frame++){
      const before=daylight(hour);
      phases.add(before.phase);
      hour=advance(hour,1/fps);
      const after=daylight(hour);
      for(const key of ['elevation','night','warmth'])assert.ok(Math.abs(after[key]-before[key])<.005);
    }
    assert.ok(Math.abs(hour-8)<1e-8);
    assert.equal(phases.size,7);
  }
  assert.equal(formatTime(advance(23.5,15)),'00:00');
});
test('weather grip and range as fractions of dry visibility',()=>{
  const expected=[[100,100],[100,90],[85,85],[65,60],[95,35],[50,65],[50,65],[60,45],[70,35],[100,73]];
  conditions.forEach((w,i)=>{
    assert.equal(w.grip,expected[i][0]/100);
    assert.equal(w.range,451*(expected[i][1]/100));
  });
});
