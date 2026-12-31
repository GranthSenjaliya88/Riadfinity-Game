import test from 'node:test';
import assert from 'node:assert/strict';
import {read,save} from '../src/progress.js';
import {profiles} from '../src/vehicle-profiles.js';
import {createDriving} from '../src/driving.js';
import {audioProfiles,audioProfile} from '../src/vehicle-audio-profiles.js';
import {layerWeights,engineState} from '../src/engine-state.js';
import {preloadEngine} from '../src/engine-synthesis.js';
import {spatial,trafficProfile} from '../src/traffic-audio.js';
import {surfaceMix} from '../src/road-audio.js';
import {models} from '../src/survival.js';

test('every copied chassis selects its own paired, phase-aligned seven-band bank',()=>{
  for(const [id,car] of Object.entries(profiles)){
    const p=audioProfile({...car});
    assert.equal(p.id,id);
    assert.equal(p.layers[0].rpm,car.idle);
    assert.equal(p.layers.at(-1).rpm,car.redline);
    assert.equal(!!p.turbo,!!car.boostTime);
    const bank=preloadEngine(p);
    assert.equal(bank.layers.length,14);
    for(const [i,{stems}] of bank.layers.entries()){
      for(const data of Object.values(stems)){
        assert.equal(data.length,2048*12);
        assert.ok(data.every(Number.isFinite));
        const power=data.reduce((a,x)=>a+x*x,0)/data.length;
        assert.ok(power>.04&&power<.34,p.id+' mean square '+power);
        let steepest=0;
        for(let j=1;j<data.length;j++)steepest=Math.max(steepest,Math.abs(data[j]-data[j-1]));
        assert.ok(Math.abs(data[0]-data.at(-1))<=steepest,p.id+' loop seam');
      }
      if(i%2)assert.notDeepEqual(stems.exhaust,bank.layers[i-1].stems.exhaust);
    }
    for(let rpm=p.idle;rpm<=p.redline;rpm+=5){
      const a=layerWeights(p,rpm,.37);
      assert.ok(Math.abs(a.reduce((sum,x)=>sum+x*x,0)-1)<1e-6);
      assert.ok(a.filter(x=>x>.00001).length<=4);
    }
  }
});

test('start, limiter, pressure release and throttle at a fixed 4000 RPM',()=>{
  for(const p of Object.values(audioProfiles)){
    const state=engineState(p);
    const m={gear:1,rpm:p.idle};
    assert.equal(state(m,0).ignition,0);
    assert.ok(state(m,p.startup.crank+.11).pitchRPM>p.idle);
    assert.equal(state(m,2).pitchRPM,p.idle);
    m.rpm=Math.min(4000,p.redline-100);
    const light=state({...m,throttle:.22},3);
    const full=state({...m,throttle:1,boost:.96},4);
    const lift=state({...m,boost:.71},5);
    assert.ok(light.load<full.load&&light.load>lift.load);
    assert.equal(full.pitchRPM,lift.pitchRPM);
    assert.ok(lift.braking>0);
    assert.equal(lift.release,p.turbo?.96:0);
    assert.equal(state(m,5.1).release,0);
    const limit=state({...m,throttle:1,rpm:p.redline+100},6);
    assert.ok(limit.limiting);
    assert.equal(limit.pitchRPM,p.redline);
    assert.equal(state({...m,rpm:p.redline-20,throttle:1},7).limiting,false);
  }
});

function run(p,speed=0){
  const driver=createDriving(p),state=engineState(audioProfile(p));
  driver.reset({},speed);
  let m={speed,lane:0},s=0;
  return (gas=0,brake=0)=>{
    m=driver.step(1/60,m.speed,m.lane,{gas,brake},{steer:0,grip:1,throttle:1,braking:1},
      {gas:30,brake:55,turn:1,top:240},{auto:false,sensitivity:100},0,s);
    s+=m.travel;
    const a=state(m,2);
    assert.equal(a.pitchRPM,m.rpm);
    assert.equal(a.gear,m.gear);
    assert.equal(a.boost,m.boost);
    return {...a,speed:m.speed};
  };
}

for(const p of [profiles.bugatti,profiles.gtr]){
  test(p.name+' launch, every real shift once, high speed, lift, braking and reverse',()=>{
    const step=run(p);
    assert.equal(step().rpm,p.idle);
    const up=[],down=[];
    let a,dipped=false,blipped=false;
    for(let i=0;i<60*75;i++){
      a=step(1);
      if(a.shift==='up')up.push(a.gear);
      dipped||=a.clutch<.24&&a.load<.24;
    }
    assert.ok(a.speed>p.top*.96&&dipped);
    assert.deepEqual(up,p.gears.slice(1).map((_,i)=>i+2));
    for(let i=0;i<60;i++)a=step();
    assert.ok(a.braking>.2&&a.boost<.02);
    for(let i=0;i<60*13;i++){
      a=step(0,1);
      if(a.shift==='down')down.push(a.gear);
      blipped||=a.blip>.24;
    }
    assert.deepEqual(down,p.gears.slice(1).map((_,i)=>p.gears.length-1-i));
    assert.ok(blipped&&a.gear===-1&&a.speed<0);
  });
  test(p.name+' throttle kickdown and gear ratio fallback',()=>{
    const step=run(p,100);
    const start=step();
    let kick=false;
    for(let i=0;i<60;i++){
      const a=step(1);
      kick||=a.shift==='down'&&a.gear<start.gear;
    }
    assert.ok(kick);
    const state=engineState(audioProfile(p));
    state({gear:1,rpm:6500},2);
    assert.equal(state({gear:2},3).rpm,6500*p.gears[1]/p.gears[0]);
    assert.equal(state({gear:2,rpm:4300},3.01).rpm,4300);
  });
}

test('signed oncoming velocity, overtaking, elevation and fleet assignments',()=>{
  const player={speed:125,lane:0,lift:7};
  const truck={type:4,lane:3.6,ahead:20,speed:75};
  const toward=spatial(truck,player);
  const opposite=spatial({...truck,speed:-75},player);
  assert.ok(toward.doppler>1&&toward.doppler<opposite.doppler);
  assert.ok(opposite.x>0&&opposite.y===-7&&opposite.z<0);
  assert.ok(spatial({...truck,ahead:-20},player).doppler<1);
  assert.deepEqual(models.map((_,type)=>trafficProfile({type}).id),
    ['hatchback','sedan','suv','van','truck','bus','pickup','electric','sports']);
  assert.equal(trafficProfile({audioType:'supercar'}).cylinders,10);
});
test('wet road persists after rain, tunnel damps spray, deck and shoulder differ',()=>{
  const zone={d:320,weight:()=>0};
  const m={lane:0},w={wet:0,moisture:.74,snow:0};
  assert.equal(surfaceMix(m,zone,w,0).surface,'wet');
  assert.ok(surfaceMix(m,zone,w,1).water<.1);
  assert.equal(surfaceMix(m,{...zone,weight:()=>1},w,0).surface,'deck');
  assert.equal(surfaceMix({...m,onRamp:true},zone,w,0).surface,'deck');
  assert.equal(surfaceMix({lane:5.43},zone,w,0).surface,'shoulder');
});
test('preserves legacy weather mute until a new mix is saved',t=>{
  const store=new Map([['roadfinity-weather-audio','off']]);
  globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  t.after(()=>delete globalThis.localStorage);
  const p=read();
  assert.equal(p.settings.weather,0);
  Object.assign(p.settings,{engine:23,weather:38,gameplay:0,music:20,audioQuality:'High'});
  save(p);
  assert.deepEqual(read().settings,p.settings);
});
