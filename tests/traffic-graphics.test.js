import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {models} from '../src/survival.js';
import {fleetCollider} from '../src/footprint.js';
import {packGeometry,prepareFleetModel} from '../src/fleet-geometry.js';
import {buildTemplate} from '../src/fleet.js';
import {reduceFleet} from '../src/fleet-reduce.js';
import {chooseLevel,distanceBatches} from '../src/fleet-distance.js';

test('projected coverage uses the active lens, drawing buffer, angle and hysteresis',()=>{
  const view=new T.PerspectiveCamera(55,16/9,.1,680);
  const batches=distanceBatches(new T.Scene(),{},null);
  const car=new T.Group(),d=car.userData;
  Object.assign(d,{meshTier:1,width:1.83,height:1.45,length:4.65});
  const measure=(range,height=720)=>{
    car.position.z=-range;
    batches.begin(view,height);
    assert.ok(batches.measure(car));
    return chooseLevel(d.pixels);
  };
  assert.deepEqual([5,10,25,50,75,100,150,200,300].map(z=>measure(z)),[0,0,1,1,2,2,3,3,4]);
  assert.equal(measure(100,1440),1);
  car.rotation.y=Math.PI/2;
  assert.equal(measure(75),1);
  car.rotation.y=0;
  view.fov=28;view.updateProjectionMatrix();
  assert.equal(measure(75),1);
  car.position.z=20;
  assert.equal(batches.measure(car),false);
  assert.equal(chooseLevel(52,0),0);
  assert.equal(chooseLevel(55,1),1);
  assert.equal(chooseLevel(48,0),1);
  assert.equal(chooseLevel(58,1),0);
});

test('every rendered reduction keeps the source footprint, four wheel pivots, glass and lamp pairs',async t=>{
  const saved=globalThis.self;
  globalThis.self=globalThis;
  t.after(()=>{if(saved===undefined)delete globalThis.self;else globalThis.self=saved});
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .setKTX2Loader({load(url,done){done(new T.Texture())}});
  for(const [i,model] of [...models,['Sports car']].entries()){
    const type=i===9?1:i;
    const file=new URL('../public/traffic/'+type+'-0.glb',import.meta.url);
    const {scene}=await loader.parseAsync(Uint8Array.from(readFileSync(file)).buffer,'');
    const parts=prepareFleetModel(scene,type,true,i===9);
    const expected=fleetCollider(parts,type);
    const {collider,hubs,variants,axles}=buildTemplate(parts,await reduceFleet(packGeometry(parts)),type,i===9);
    assert.deepEqual(collider,expected);
    assert.equal(variants.length,5);
    assert.equal(hubs.length,4);
    assert.ok(Math.abs(collider.minX+collider.maxX)<.15);
    assert.ok(Math.abs(collider.minZ+collider.maxZ)<.36);
    assert.ok(axles.wheelbase>2&&axles.wheelbase<6);
    const counts=[];
    for(const [level,v] of variants.entries()){
      const label=model[0]+' LOD '+level;
      const meshes=level<2?v:[{geometry:v}];
      const bounds=new T.Box3(),mounts=new Set(),lights=new Set();
      let glass=false,triangles=0;
      for(const {geometry,alternate,pivot,role} of meshes){
        const g=alternate??geometry;
        triangles+=g.index.count/3;
        const {position,hub,finish}=g.attributes;
        assert.ok(g.index.array.every(n=>n<position.count),label);
        for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite),label);
        g.computeBoundingBox();
        const b=g.boundingBox.clone();
        if(pivot){b.translate(pivot);mounts.add(pivot.toArray().join())}
        bounds.union(b);
        glass||=role==='glass';
        for(let j=0;j<position.count;j++){
          if(hub?.getY(j)>0)mounts.add([hub.getX(j),hub.getY(j),hub.getZ(j)].join());
          const code=finish?.getZ(j);
          glass||=code===12;
          if(code===1||code===2||code===9)lights.add((code===9?1:code)*Math.sign(position.getX(j)));
        }
      }
      assert.ok(glass,label);
      assert.equal(mounts.size,4,label);
      for(const hub of hubs)assert.ok(mounts.has(hub.toArray().map(Math.fround).join())||mounts.has(hub.toArray().join()),label);
      assert.deepEqual([...lights].filter(Boolean).sort(),[-1,-2,1,2],label);
      assert.ok(Math.abs(bounds.min.y)<.026,label);
      assert.ok(bounds.min.z<=-collider.maxZ+.08&&bounds.max.z>=-collider.minZ-.08,label);
      assert.ok(bounds.min.x<=collider.minX+.045&&bounds.max.x>=collider.maxX-.045,label);
      assert.ok(triangles<[45000,18000,6000,1800,1200][level],label);
      if(level)assert.ok(triangles<counts.at(-1),label);
      counts.push(triangles);
    }
    t.diagnostic(model[0]+' '+counts.join(' / '));
  }
});
