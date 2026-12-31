import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Box3,Texture,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {prepareFleetModel} from '../src/fleet.js';
import {models} from '../src/survival.js';

test('traffic detail levels face forward, fit their lanes and keep axles aligned',async t=>{
  // Geometry test only. The game decodes KTX2 in WebGL workers.
  const old=globalThis.self;
  globalThis.self=globalThis;
  t.after(()=>{if(old===undefined)delete globalThis.self;else globalThis.self=old});
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .setKTX2Loader({load(url,done){done(new Texture())}});
  for(const [type,[name,width,length]] of models.entries()){
    let previous;
    for(const lod of type===1?[0,1,2]:[0,2]){
      const file=new URL('../public/traffic/'+type+'-'+lod+'.glb',import.meta.url);
      const gltf=await loader.parseAsync(Uint8Array.from(readFileSync(file)).buffer,'');
      const parts=prepareFleetModel(gltf.scene,type,lod!==2);
      const front=gltf.scene.getObjectByName('wheel_FL').getWorldPosition(new Vector3());
      const rear=gltf.scene.getObjectByName('wheel_RL').getWorldPosition(new Vector3());
      assert.ok(front.z<rear.z,name);
      const bounds=new Box3();
      let triangles=0;
      for(const {geometry,pivot} of parts){
        for(const attr of Object.values(geometry.attributes))assert.ok(attr.array.every(Number.isFinite),name);
        geometry.computeBoundingBox();
        const box=geometry.boundingBox.clone();
        if(pivot)box.translate(pivot);
        bounds.union(box);triangles+=geometry.index.count/3;
      }
      const size=bounds.getSize(new Vector3());
      assert.ok(Math.abs(size.z-length)<.13&&Math.abs(size.x-width)<.32,name);
      assert.ok(Math.abs(bounds.min.y)<.02,name);
      assert.ok(parts.some(p=>p.role==='glass'),name);
      const articulated=lod===2?prepareFleetModel(gltf.scene,type,true):parts;
      const hubs=articulated.filter(p=>p.pivot);
      assert.equal(new Set(hubs.map(p=>[p.pivot.x,p.pivot.z].join('/'))).size,4,name);
      for(const {geometry,pivot} of hubs){
        geometry.computeBoundingBox();
        const wheel=geometry.boundingBox.getSize(new Vector3());
        if(wheel.y>pivot.y*1.8){
          assert.ok(Math.abs(wheel.y-wheel.z)<.035,name+' tire eccentricity');
          assert.ok(Math.abs(pivot.y-wheel.y*.5)<.02,name+' tire contact');
        }
      }
      if(previous)assert.ok(triangles<previous,name);
      previous=triangles;
    }
  }
});
