import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera} from 'three';
import {createCameraRig} from '../src/camera.js';

function mount(speed,view=0,shake=true,reducedMotion=false){
  const player=new Group(),glass=new Group(),camera=new PerspectiveCamera(55,16/9);
  glass.name='Windows';
  player.add(glass);
  const settings={height:0,shake,reducedMotion};
  const rig=createCameraRig(camera,player,[],settings);
  rig.reset(speed,view);
  return {player,settings,camera,rig};
}

// Compare two identical rigs to isolate shake from following, zoom and pan.
function measure(speed,view=0,hz=60){
  const a=mount(speed,view),b=mount(speed,view,false);
  let sum=0,peak=0,angle=0;
  for(let i=0;i<hz*7;i++){
    for(const {rig} of [a,b])rig.update(1/hz,speed,0);
    if(i<hz)continue;
    const d=a.camera.position.distanceTo(b.camera.position);
    sum+=d*d;
    peak=Math.max(peak,d);
    angle=Math.max(angle,a.camera.quaternion.angleTo(b.camera.quaternion));
    assert.equal(a.camera.fov,b.camera.fov);
  }
  return {rms:Math.sqrt(sum/(hz*6)),peak,angle};
}

test('continuous vibration rises gradually through highway and hypercar speeds',()=>{
  assert.equal(measure(0).peak,0);
  let previous=0;
  for(const speed of [25,60,100,150,220,300,420]){
    const {rms,peak,angle}=measure(speed);
    assert.ok(rms>previous&&peak<.026&&angle<.005);
    previous=rms;
  }
  assert.ok(measure(60).rms<.002);
  assert.ok(measure(300).rms>.005);
});

test('six mounts keep a stable amplitude at 30, 60 and 144 Hz with a softer cockpit',()=>{
  const chase=measure(240).rms;
  for(let view=0;view<6;view++){
    const base=measure(240,view).rms;
    assert.ok(base>0);
    if(view===1)assert.ok(base<chase*.4);
    for(const hz of [30,144])assert.ok(Math.abs(measure(240,view,hz).rms/base-1)<.025);
  }
});

test('bumps are bounded, settings suppress vibration and reset clears shake history',()=>{
  const a=mount(250),b=mount(250);
  for(let i=0;i<120;i++){
    a.rig.update(1/60,250,0,false,0,i===119?.02:0);
    b.rig.update(1/60,250,0);
  }
  const kick=a.camera.position.y-b.camera.position.y;
  assert.ok(kick>.001&&kick<.015);
  assert.equal(a.player.position.length(),0);
  a.settings.shake=false;
  const quiet=mount(250,0,false);
  for(const {rig} of [a,quiet])rig.update(1/60,250,0);
  assert.deepEqual(a.camera.position,quiet.camera.position);
  assert.ok(a.camera.quaternion.equals(quiet.camera.quaternion));
  a.settings.shake=true;
  a.rig.reset(250);
  const fresh=mount(250);
  for(const {rig} of [a,fresh])rig.update(1/60,250,0);
  assert.deepEqual(a.camera.position,fresh.camera.position);
  const reduced=mount(250,0,true,true);
  const initial=reduced.camera.position.clone();
  reduced.rig.update(1/60,250,0,false,90,.02);
  assert.deepEqual(reduced.camera.position,initial);
});
