import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {models,fallbackTypes} from '../src/survival.js';

test('scenery is self-contained and traffic fits the simulation',async()=>{
  const bytes=readFileSync(new URL('../public/scenery/roadside.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  scene.traverse(node=>{
    if(!node.isMesh)return;
    for(const attr of Object.values(node.geometry.attributes)){
      assert.ok(attr.array.every(Number.isFinite),node.name);
    }
    node.geometry.computeBoundingBox();
  });
  for(const name of ['pineBark','pineLeaves','oakBark','oakLeaves','building-e','building-a','water-tower','light-curved','construction-cone']){
    assert.ok(scene.getObjectByName(name)?.isMesh,name);
  }
  for(const [id,[name]] of models.entries()){
    const [,w,l,h]=models[fallbackTypes[id]];
    const {min,max}=scene.getObjectByName('vehicle'+fallbackTypes[id]).geometry.boundingBox;
    assert.ok(Math.abs(min.y)<.01 && Math.abs(max.y-h)<.06,name);
    assert.ok(Math.abs(max.x-min.x-w)<.23 && Math.abs(max.z-min.z-l)<.17,name);
  }
});
