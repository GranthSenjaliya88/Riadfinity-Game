// Only the ephemeral public key crosses the network. No persisted keys or model cache.
export async function loadVehicle(loader,progress,car='bugatti'){
  const {subtle}=globalThis.crypto;
  if(!subtle)throw Error('Vehicle loading requires HTTPS or localhost');
  const keys=await subtle.generateKey({
    name:'RSA-OAEP',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])
  },false,['wrapKey','unwrapKey']);
  const publicKey=await subtle.exportKey('spki',keys.publicKey);
  const response=await fetch('/api/vehicle',{
    method:'POST',mode:'same-origin',cache:'no-store',redirect:'error',
    headers:{'X-Roadfinity-Car':car,'X-Roadfinity-View':'vehicle','X-Roadfinity-Key':btoa(String.fromCharCode(...new Uint8Array(publicKey)))}
  });
  if(!response.ok)throw Error('Vehicle service unavailable');
  const total=Number(response.headers.get('Content-Length'));
  if(total>4450000)throw Error('Invalid vehicle size');
  const reader=response.body.getReader();
  const chunks=[];
  let loaded=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    loaded+=value.length;
    if(loaded>4450000){await reader.cancel();throw Error('Invalid vehicle size')}
    chunks.push(value);
    progress?.({loaded,total});
  }
  const packet=new Uint8Array(loaded);
  let offset=0;
  for(const chunk of chunks){packet.set(chunk,offset);offset+=chunk.length}
  const key=await subtle.unwrapKey('raw',packet.subarray(0,256),keys.privateKey,
    'RSA-OAEP','AES-GCM',false,['decrypt']);
  const plain=new Uint8Array(await subtle.decrypt({name:'AES-GCM',iv:packet.subarray(256,268)},key,packet.subarray(268)));
  let uri;
  try{
    const header=new DataView(plain.buffer);
    if(header.getUint32(0)!==0x52465631)throw Error('Unknown vehicle package');
    const split=plain.length-header.getUint32(4,true);
    const doc=JSON.parse(new TextDecoder().decode(plain.subarray(split)));
    if(doc.buffers[0].byteLength!==split-8)throw Error('Invalid vehicle buffer');
    uri=URL.createObjectURL(new Blob([plain.subarray(8,split)]));
    doc.buffers[0].uri=uri;
    return await loader.parseAsync(doc,'');
  }finally{
    plain.fill(0);
    if(uri)URL.revokeObjectURL(uri);
  }
}
