import test from 'node:test';
import assert from 'node:assert/strict';
import {ShaderLib} from 'three';
import {relief,sampleRelief} from '../src/relief.js';

test('packed surface data preserves the original byte precision for all four channels',()=>{
  const width=8,height=8;
  const data=Uint8ClampedArray.from({length:4*width*height},(_,i)=>i*73%256);
  const image={width,height,getContext:()=>({getImageData:()=>({data})})};
  const {normalMap,roughnessMap,aoMap}=relief({image},.68);
  assert.equal(normalMap,roughnessMap);
  assert.equal(aoMap,roughnessMap);
  const red=(x,y)=>data[4*((x+8)%8+8*((y+8)%8))];
  const value=(x,y)=>Math.min(122,red(x,y));
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const v=value(x,y),offset=4*(x+8*y);
    const expected=new Uint8ClampedArray([
      200+v*.74,red(x,y)>148?153:143+v*.86,
      128+.68*(value(x-1,y)-value(x+1,y)),
      128+.68*(value(x,y+1)-value(x,y-1))
    ]);
    assert.deepEqual([...normalMap.image.data.slice(offset,offset+4)],[...expected]);
  }
});

test('surface shaders reuse the original roughness sample for normal and AO',()=>{
  const shader={fragmentShader:ShaderLib.standard.fragmentShader};
  sampleRelief(shader);
  assert.match(shader.fragmentShader,/texelRoughness\.ba/);
  assert.match(shader.fragmentShader,/texelRoughness\.r\b/);
  assert.doesNotMatch(shader.fragmentShader,/texture2D\( (aoMap|normalMap),/);
  assert.ok(shader.fragmentShader.indexOf('#include <roughnessmap_fragment>')<shader.fragmentShader.indexOf('texelRoughness.ba'));
});
