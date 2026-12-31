import {openVault,packVehicle,seal,verifyVehicle,vaultPath} from '../server/vault.js';
import {modes,modeCover} from '../src/progress.js';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS,EXTMeshoptCompression} from '@gltf-transform/extensions';
import {textureCompress} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
import sharp from 'sharp';
import {stat,writeFile} from 'node:fs/promises';

// Fail the build when a checkout omitted runtime assets or decoder notices.
const required=[
  'hero.webp','modes.webp',...Object.keys(modes).map(modeCover),'menu-icons.svg','industrial_sunset_02_1k.hdr','icon.svg',
  'scenery/bark.jpg','scenery/distant.webp','scenery/oak.png','scenery/pine.png',
  'scenery/licenses/EZ-Tree.txt','scenery/licenses/Textures.md',
  ...[1,2,3,4].map(i=>'scenery/licenses/Kenney-'+i+'.txt'),
  'traffic/basis_transcoder.js','traffic/basis_transcoder.wasm','traffic/CREDITS.md',
  'traffic/Apache-2.0.txt','traffic/meshoptimizer-MIT.txt','traffic/1-1.glb',
  ...Array.from({length:9},(_,id)=>[0,2].map(level=>'traffic/'+id+'-'+level+'.glb')).flat()
];
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder
});
async function compress(path){
  const doc=await io.read(path);
  // Preserve mesh names, wheel pivots, vertex precision and material boundaries.
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  await doc.transform(textureCompress({encoder:sharp,targetFormat:'webp',resize:[1024,1024],quality:91}));
  const data=await io.writeBinary(doc);
  const check=await io.readBinary(data);
  for(const key of ['listNodes','listMeshes','listMaterials','listTextures']){
    const names=root=>root[key]().map(item=>item.getName()).sort();
    if(JSON.stringify(names(doc.getRoot()))!==JSON.stringify(names(check.getRoot())))throw Error(path+' changed '+key);
  }
  const before=(await stat(path)).size;
  if(data.length>=before)throw Error('Compression failed for '+path);
  console.log(path,before,'->',data.length);
  return data;
}

if(process.argv.includes('--vehicle')){
  const model=await compress(join(homedir(),'.roadfinity','bugatti.glb'));
  const payload=packVehicle(Buffer.from(model));
  verifyVehicle(payload);
  await writeFile(vaultPath,await seal(payload));
  const recovered=await openVault();
  if(!payload.equals(recovered))throw Error('Vehicle round trip failed');
  console.log('Protected vehicle verified');
}else{
  for(const file of required){
    const asset=await stat('dist/'+file);
    if(!asset.isFile()||!asset.size)throw Error('Invalid asset '+file);
  }
  for(const car of ['bugatti','gtr']){
    const vehicle=await openVault(car);
    verifyVehicle(vehicle);
    vehicle.fill(0);
  }
  const path='dist/scenery/roadside.glb';
  await writeFile(path,await compress(path));
}
