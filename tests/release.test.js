import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,MeshBasicMaterial,Texture,BoxGeometry} from 'three';
import {disposeScene} from '../src/dispose.js';
import {placements} from '../src/placements.js';
import {readFile} from 'node:fs/promises';

test('both entry pages set the dark canvas and load styles before JavaScript',async()=>{
  for(const file of ['index.html','play.html']){
    const html=await readFile(new URL('../'+file,import.meta.url),'utf8');
    const head=html.split('</head>')[0];
    assert.match(head,/<html[^>]+background:#0[0-9a-f]{5}/);
    assert.match(head,/<meta name="color-scheme" content="dark"/);
    assert.match(head,/<link rel="stylesheet"/);
  }
});

test('placements fail closed and are never eligible during a journey',()=>{
  const context={page:'play',mode:'infinite',coins:4,verification:true,consent:true,approved:true};
  for(const state of ['playing','ready','paused','menu',undefined]){
    assert.deepEqual(placements({...context,state}),[]);
  }
  const end={...context,state:'over'};
  for(const key of ['approved','consent'])for(const value of [undefined,false,'true']){
    assert.deepEqual(placements({...end,[key]:value}),[]);
  }
  for(const mode of ['daily','relax','unknown'])assert.deepEqual(placements({...end,mode}),[]);
  assert.deepEqual(placements({...end,verification:false}),['interstitial']);
  assert.deepEqual(placements({...end,coins:0}),['interstitial','continue']);
  assert.deepEqual(placements(end),['interstitial','continue','doubleCoins']);
  for(const page of ['home','about','records','modes']){
    assert.deepEqual(placements({page,state:'menu'}),[]);
    assert.deepEqual(placements({...context,page,state:'menu'}),['banner','sidebar']);
    assert.deepEqual(placements({...context,page,state:'playing'}),[]);
  }
});

test('scene retirement releases shared materials, textures and geometry once',()=>{
  const scene=new Group(),geometry=new BoxGeometry(),map=new Texture();
  const material=new MeshBasicMaterial({map});
  scene.add(new Mesh(geometry,[material,material]),new Mesh(geometry,material));
  const calls=[];
  for(const resource of [geometry,map,material])resource.addEventListener('dispose',()=>calls.push(resource));
  disposeScene(scene);
  disposeScene(scene);
  assert.equal(scene.children.length,0);
  assert.equal(calls.length,3);
  assert.equal(new Set(calls).size,3);
});

import {read} from '../src/progress.js';
import {resolveGraphics} from '../src/quality.js';

test('bad save fields are isolated from valid records and preferences',t=>{
  const data={coins:11,best:'bad',levels:{handling:-4,braking:55},settings:{camera:'broken',graphics:'broken',weather:0,effects:'broken'}};
  globalThis.localStorage={getItem:key=>key==='roadfinity-progress-v1'?JSON.stringify(data):null};
  t.after(()=>delete globalThis.localStorage);
  const p=read();
  assert.equal(p.coins,11);
  assert.equal(p.best,0);
  assert.equal(p.levels.handling,0);
  assert.equal(p.levels.braking,5);
  assert.equal(p.settings.camera,'Chase');
  assert.equal('effects' in p.settings,false);
  assert.equal(p.settings.graphics,'Auto');
  assert.equal(p.settings.weather,0);
});

test('touch devices start on Low, respect manual overrides and can advance to Medium',t=>{
  let tier;
  globalThis.matchMedia=()=>({matches:true});
  globalThis.localStorage={getItem:()=>tier};
  t.after(()=>{delete globalThis.localStorage;delete globalThis.matchMedia});
  assert.equal(resolveGraphics({graphics:'Auto'}),0);
  assert.equal(resolveGraphics({graphics:'High'}),2);
  tier='Medium';
  assert.equal(resolveGraphics({graphics:'Auto'}),1);
});
