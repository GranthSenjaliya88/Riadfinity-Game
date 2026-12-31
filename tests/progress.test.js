import test from 'node:test';
import assert from 'node:assert/strict';
import {buy,credit,read,save,tuning,specs} from '../src/progress.js';
test('garage selection persists and invalid or older saves default to Bugatti',t=>{
  let data='{}';
  globalThis.localStorage={getItem:k=>k==='roadfinity-progress-v1'?data:null,setItem:(_,v)=>{data=v}};
  t.after(()=>delete globalThis.localStorage);
  const profile=read();
  assert.equal(profile.car,'bugatti');
  profile.car='gtr';
  save(profile);
  assert.equal(read().car,'gtr');
  save({...profile,car:'unknown'});
  assert.equal(read().car,'bugatti');
});
test('banking, repeat checkpoints, reloads, upgrade effects and caps',()=>{
  const store=new Map();
  globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const p=read();
  assert.equal(buy(p,'speed'),false);
  const stats={coins:375,score:9000,passes:120,near:18,max:132};
  let paid=credit(p,stats,0,9);
  credit(p,stats,paid,9);
  assert.equal(p.coins,375);
  for(const k of Object.keys(specs)){
    for(let i=0;i<5;i++)assert.ok(buy(p,k));
    assert.equal(buy(p,k),false);
  }
  save(p);const loaded=read();
  assert.equal(loaded.coins,0);
  assert.equal(loaded.best,9);
  assert.deepEqual(tuning(loaded.levels),{top:270,gas:39,turn:1.25,brake:71.5,health:150});
  delete globalThis.localStorage;
});
