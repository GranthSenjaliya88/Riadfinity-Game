import {webcrypto,randomBytes} from 'node:crypto';
import {openVault} from '../server/vault.js';

const {subtle}=webcrypto;
const rsa={name:'RSA-OAEP',hash:'SHA-256'};

export default async function vehicle(req,res){
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('X-Content-Type-Options','nosniff');
  const stop=status=>{res.statusCode=status;res.end()};
  if(req.method!=='POST')return stop(405);
  const h=req.headers;
  const scheme=process.env.VERCEL||req.socket?.encrypted?'https':'http';
  if(h.origin!==scheme+'://'+h.host||h['sec-fetch-site']!=='same-origin'||h['x-roadfinity-view']!=='vehicle'){
    return stop(403);
  }
  // Accept only the browser's ephemeral public key. No model paths or arbitrary file inputs.
  const encoded=h['x-roadfinity-key'];
  if(typeof encoded!=='string'||encoded.length!==392)return stop(400);
  let recipient;
  try{
    recipient=await subtle.importKey('spki',Buffer.from(encoded,'base64'),rsa,false,['wrapKey']);
    if(recipient.algorithm.modulusLength!==2048)return stop(400);
  }catch{return stop(400)}

  let plain;
  try{
    const car=h['x-roadfinity-car']??'bugatti';
    if(car!=='bugatti'&&car!=='gtr')return stop(400);
    plain=await openVault(car);
    const key=await subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
    const wrapped=await subtle.wrapKey('raw',key,recipient,'RSA-OAEP');
    const iv=randomBytes(12);
    const body=await subtle.encrypt({name:'AES-GCM',iv},key,plain);
    const packet=Buffer.concat([Buffer.from(wrapped),iv,Buffer.from(body)]);
    res.setHeader('Content-Type','application/octet-stream');
    res.setHeader('Content-Length',packet.length);
    res.end(packet);
  }catch{
    stop(503);
  }finally{plain?.fill(0)}
}
