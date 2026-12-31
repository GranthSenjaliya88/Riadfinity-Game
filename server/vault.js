import {webcrypto,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';

const {subtle}=webcrypto;
const label=Buffer.from('Roadfinity/vehicle/v1');
export const vaultPath=join(process.cwd(),'server','vehicle.rfv');

async function masterKey(){
  let secret=process.env.ROADFINITY_MODEL_KEY;
  if(!secret&&!process.env.VERCEL){
    secret=(await readFile(join(homedir(),'.roadfinity','vehicle.key'),'utf8')).trim();
  }
  if(!secret||!/^([A-Za-z0-9+/]{43})=$/.test(secret))throw Error('Missing or invalid ROADFINITY_MODEL_KEY');
  return subtle.importKey('raw',Buffer.from(secret,'base64'),'AES-GCM',false,['encrypt','decrypt']);
}

export async function seal(payload){
  const iv=randomBytes(12);
  const ciphertext=await subtle.encrypt({name:'AES-GCM',iv,additionalData:label},await masterKey(),payload);
  return Buffer.concat([iv,Buffer.from(ciphertext)]);
}

export async function openVault(car='bugatti'){
  if(car!=='bugatti'&&car!=='gtr')throw Error('Unknown vehicle');
  const bytes=await readFile(car==='gtr'?join(process.cwd(),'server','gtr.rfv'):vaultPath);
  const data=await subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:label},await masterKey(),bytes.subarray(12));
  return Buffer.from(data);
}

// RFV1 stores the scene description and meshopt buffer separately, without a GLB container.
export function packVehicle(glb){
  const jsonLength=glb.readUInt32LE(12);
  const doc=JSON.parse(glb.toString('utf8',20,20+jsonLength));
  const binary=glb.subarray(28+jsonLength);
  if(doc.buffers[0].byteLength!==binary.length||doc.buffers.some(b=>b.uri)||doc.images.some(i=>i.uri)){
    throw Error('Expected embedded vehicle data');
  }
  const manifest=Buffer.from(JSON.stringify(doc));
  const header=Buffer.alloc(8);
  header.write('RFV1');header.writeUInt32LE(manifest.length,4);
  return Buffer.concat([header,binary,manifest]);
}

export function verifyVehicle(bytes){
  if(bytes.length+284>4450000||bytes.toString('ascii',0,4)!=='RFV1')throw Error('Invalid vehicle size or format');
  const start=bytes.length-bytes.readUInt32LE(4);
  const doc=JSON.parse(bytes.toString('utf8',start));
  if(start!==8+doc.buffers[0].byteLength)throw Error('Invalid buffer size');
  for(const wheel of ['LF','RF','LR','RR']){
    if(!doc.nodes.some(n=>n.name==='Wheel_01_'+wheel))throw Error('Missing wheel '+wheel);
  }
}
