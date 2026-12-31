import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import vehicle from '../api/vehicle.js';
import {loadVehicle} from '../src/vehicle-resource.js';
import {openVault,verifyVehicle} from '../server/vault.js';

function request(method,headers){
  const response={headers:{},statusCode:200,
    setHeader(key,value){this.headers[key]=value},
    end(body){this.body=body}};
  return vehicle({method,headers:{host:'localhost',...headers}},response).then(()=>response);
}
const local={origin:'http://localhost','sec-fetch-site':'same-origin','x-roadfinity-view':'vehicle'};

test('GT-R package has four wheel and caliper assemblies and stays outside public assets',async()=>{
  const data=await openVault('gtr');
  verifyVehicle(data);
  const doc=JSON.parse(data.toString('utf8',data.length-data.readUInt32LE(4)));
  assert.ok(doc.materials.some(m=>m.name==='GTR_Tire'));
  for(const side of ['LF','RF','LR','RR'])assert.ok(doc.nodes.some(n=>n.name==='Caliper'+side));
  await assert.rejects(openVault('unknown'));
  data.fill(0);
});

test('direct, missing-context, cross-origin and malformed vehicle requests fail closed',async()=>{
  for(const [method,headers,status] of [
    ['GET',local,405],['OPTIONS',local,405],['POST',{},403],
    ['POST',{...local,origin:'https://example.org'},403],
    ['POST',{...local,'sec-fetch-site':'cross-site'},403],['POST',local,400],
    ['POST',{...local,'x-roadfinity-key':'!'.repeat(392)},400]
  ]){
    const result=await request(method,headers);
    assert.equal(result.statusCode,status);
    assert.equal(result.body,undefined);
    assert.match(result.headers['Cache-Control'],/no-store/);
  }
});

test('client and server interoperate, reject damaged responses and never reuse ciphertext',async t=>{
  const original=globalThis.fetch,oldKey=process.env.ROADFINITY_MODEL_KEY;
  t.after(()=>{
    globalThis.fetch=original;
    if(oldKey===undefined)delete process.env.ROADFINITY_MODEL_KEY;
    else process.env.ROADFINITY_MODEL_KEY=oldKey;
  });
  const raw=await openVault();
  verifyVehicle(raw);
  raw.fill(0);
  let previous,damage=false,parsed=0;
  globalThis.fetch=async(path,options)=>{
    assert.equal(path,'/api/vehicle');
    assert.equal(options.cache,'no-store');
    const headers=Object.fromEntries(new Headers(options.headers));
    const result=await request(options.method,{...local,...headers});
    if(result.statusCode!==200)return new Response(null,{status:result.statusCode});
    const packet=result.body;
    assert.ok(packet.length<4450000);
    assert.ok(!packet.includes(Buffer.from('Wheel_01_LF')));
    if(previous)assert.ok(!packet.equals(previous));
    previous=packet;
    if(damage)packet[packet.length-1]^=1;
    return new Response(packet,{headers:result.headers});
  };
  const loader={parseAsync(doc){
    parsed++;
    assert.match(doc.buffers[0].uri,/^blob:/);
    assert.equal(doc.meshes.length,56);
    assert.equal(doc.images.length,31);
    return doc.buffers[0].uri;
  }};
  for(let i=0;i<2;i++){
    const uri=await loadVehicle(loader);
    await assert.rejects(original(uri));
  }
  damage=true;
  await assert.rejects(loadVehicle(loader),{name:'OperationError'});
  process.env.ROADFINITY_MODEL_KEY=randomBytes(32).toString('base64');
  await assert.rejects(loadVehicle(loader),/unavailable/);
  assert.equal(parsed,2);
});

test('private vehicle and key are absent from public output',()=>{
  for(const root of ['public','dist']){
    if(!existsSync(root))continue;
    for(const file of readdirSync(root,{recursive:true,withFileTypes:true})){
      if(!file.isFile())continue;
      assert.doesNotMatch(file.name,/bugatti|\.rfv$|\.key$|\.blend$|\.fbx$/i);
      if(file.name.endsWith('.glb')||file.name.endsWith('.js')){
        const data=readFileSync(file.parentPath+'/'+file.name);
        for(const name of ['Wheel_01_LF','/models/cars/bugatti.glb','ROADFINITY_MODEL_KEY']){
          assert.ok(!data.includes(Buffer.from(name)),file.name);
        }
      }
    }
  }
});
