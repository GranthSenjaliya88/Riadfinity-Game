import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseTier,adapt,tiers,performanceBudget} from '../src/quality.js';
import {PerspectiveCamera,Group,Vector3} from 'three';
import {createCameraRig} from '../src/camera.js';
import {crag,guardrail,saguaro} from '../src/scenery.js';

test('automatic tier uses measured hints and manual overrides win',()=>{
  for(const tier of tiers)assert.equal(chooseTier(tier,2,1,'High'),tier);
  assert.equal(chooseTier('Auto',4,2),'Low');
  assert.equal(chooseTier('Auto',8,8),'High');
  assert.equal(chooseTier('Auto',8,8,'Medium'),'Medium');
  assert.equal(adapt(.62,18),.62);
  assert.equal(adapt(1,60),1);
  assert.equal(adapt(.8,48),.8);
});
test('slow windows lower resolution and shadow budget, fast ones restore both',t=>{
  const old=[globalThis.innerWidth,globalThis.innerHeight,globalThis.devicePixelRatio];
  Object.assign(globalThis,{innerWidth:1280,innerHeight:720,devicePixelRatio:1});
  t.after(()=>{[globalThis.innerWidth,globalThis.innerHeight,globalThis.devicePixelRatio]=old});
  const renderer={shadowMap:{},setSize(){},setPixelRatio(x){this.ratio=x}};
  const shadow={mapSize:{set(x){this.x=x}}};
  const budget=performanceBudget(renderer,{lights:{sun:{shadow}}},{tier:3});
  for(let i=0;i<180;i++)budget.sample(.05);
  assert.ok(renderer.ratio<.8);
  assert.equal(shadow.mapSize.x,1536);
  for(let i=0;i<2000;i++)budget.sample(1/60);
  assert.equal(renderer.ratio,1);
  assert.equal(shadow.mapSize.x,2048);
});
test('manual Ultra holds 1080p and the full shadow map through a slow window',t=>{
  const old=[globalThis.innerWidth,globalThis.innerHeight,globalThis.devicePixelRatio];
  Object.assign(globalThis,{innerWidth:1920,innerHeight:1080,devicePixelRatio:1});
  t.after(()=>{[globalThis.innerWidth,globalThis.innerHeight,globalThis.devicePixelRatio]=old});
  const renderer={shadowMap:{},setSize(w,h){this.size=[w*this.ratio,h*this.ratio]},setPixelRatio(x){this.ratio=x}};
  const shadow={mapSize:{set(x){this.x=x}}};
  const budget=performanceBudget(renderer,{lights:{sun:{shadow}}},{tier:3,automatic:false});
  for(let i=0;i<600;i++)budget.sample(.05);
  assert.deepEqual(renderer.size,[1920,1080]);
  assert.equal(shadow.mapSize.x,2048);
});
test('all camera mounts stay finite and reduced motion holds the field of view',()=>{
  const player=new Group(),windows=new Group(),camera=new PerspectiveCamera();
  windows.name='Windows';player.add(windows);
  const rig=createCameraRig(camera,player,[],{height:0,shake:true,reducedMotion:true});
  for(let i=0;i<6;i++){
    rig.reset(0,i);
    const start=camera.fov;
    for(let j=0;j<100;j++)rig.update(.016,150,1);
    assert.equal(camera.fov,start);
    assert.ok(Number.isFinite(camera.position.distanceTo(new Vector3())));
  }
  assert.equal(rig.name,'Bumper');
});
test('GT-R cockpit swaps the exterior tint for the cabin on camera cuts and resets',()=>{
  const player=new Group(),glass=new Group(),cabin=new Group(),camera=new PerspectiveCamera();
  player.userData.car='gtr';
  glass.name='Windows';cabin.name='Interior';player.add(glass,cabin);
  const rig=createCameraRig(camera,player,[],{height:0,shake:false,reducedMotion:false});
  rig.reset(65);
  assert.ok(glass.visible&&!cabin.visible);
  rig.next();
  rig.update(.016,65,0);
  assert.ok(glass.visible&&!cabin.visible);
  rig.finishTransition(65);
  assert.equal(rig.name,'Cockpit');
  assert.ok(!glass.visible&&cabin.visible);
  assert.ok(camera.position.x<0&&camera.position.y>1&&camera.position.y<1.3);
  rig.next();
  for(let i=0;i<30;i++)rig.update(1/60,65,0);
  assert.equal(rig.name,'Hood');
  assert.ok(glass.visible&&!cabin.visible);
  rig.reset(65,1);
  assert.ok(!glass.visible&&cabin.visible);
  rig.reset(65);
  assert.ok(glass.visible&&!cabin.visible);
});
test('shared scenery meshes have finite geometry and unit normals',()=>{
  for(const create of [crag,guardrail,saguaro]){
    const g=create();g.computeBoundingSphere();
    assert.ok(g.boundingSphere.radius>0);
    const n=g.attributes.normal;
    for(let i=0;i<n.count;i++)assert.ok(Math.abs(new Vector3().fromBufferAttribute(n,i).length()-1)<.001);
    g.dispose();
  }
});
