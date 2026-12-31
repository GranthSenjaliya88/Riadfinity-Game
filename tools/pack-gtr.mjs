import * as T from 'three';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {readFileSync} from 'node:fs';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
// Run with the original FBX and extracted textures directory outside the public tree.
const [, ,source,textureDir]=process.argv;
if(!source||!textureDir)throw Error('Usage: node tools/pack-gtr.mjs <model.fbx> <textures-directory>');
globalThis.window={innerWidth:1000,innerHeight:800,URL};
T.TextureLoader.prototype.load=()=>new T.Texture();
const buf=readFileSync(source);
const scene=new FBXLoader().parse(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'');
scene.updateMatrixWorld(true);

import {Document,NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,simplifyPrimitive,meshopt} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import {seal,packVehicle,verifyVehicle} from '../server/vault.js';
import {writeFileSync} from 'node:fs';
const doc=new Document(),buffer=doc.createBuffer(),root=doc.createScene();
const maps={};
for(const file of readdirSync(textureDir).filter(f=>/BaseColor|caliper/.test(f))){
 const id=file.match(/\.(\d{3})_/)?.[1]||'caliper';
 const img=await sharp(readFileSync(join(textureDir,file))).resize(512,512).jpeg({quality:83}).toBuffer();
 maps[id]=doc.createTexture(id).setMimeType('image/jpeg').setImage(img);
}
// Material slots in NznCG’s FBX. Rebuild the Cycles finish with metallic/roughness materials.
const attrs={
 bodycolor:['CSR2_Coloured',0xd4dbe1,.48,.28],
 '016':['GTR_Tire',0xffffff,0,.88,'016'],
 '086':['GTR_Rim',0x3c4149,.82,.26],
 '084':['rimtrim',0xc40510],'085':['rimtrim',0xc40510],
 '015':['caliper',0xffffff,.38,.32,'caliper'],'526':['caliper',0xffffff,.38,.32,'caliper'],
 'brakerotor.001':['GTR_Rotor',0xffffff,.72,.42,'141'],
 '024':['carbon',0xffffff,.34,.32,'024'],'027':['wing',0xffffff,.42,.29,'027'],
 '035':['splitter',0xffffff,.4,.27,'035'],'061':['hood',0xffffff,.28,.28,'061'],
 '040':['tint',0x122033,.54,.12],'019':['tint',0x122033,.54,.12],'002':['tint',0x122033,.54,.12],
 '052':['GlassRed',0xb20b09],'055':['brake park light',0xd5080a],
 '054':['brake light',0xb30005],'060':['brake light',0xb30005],
 '053':['red',0xc3070b],'056':['red',0xc3070b],'057':['red',0xc3070b],
 '653':['GlassClear',0xaabbcc],'636':['headlight',0xffffff],'650':['Park light',0xddddff],
 '005':['red',0xe30a20],'093':['red',0xe30a20],
 '092':['mirror',0x99aaba,.95,.08]
};
const bins=new Map();
scene.traverse(o=>{
 if(!o.isMesh)return;
 const g=o.geometry.clone().applyMatrix4(o.matrixWorld),{position:p,normal:n,uv}=g.attributes;
 if(g.index)throw Error('indexed');
 for(const {start,count,materialIndex} of g.groups.length?g.groups:[{start:0,count:p.count,materialIndex:0}]){
 const m=[o.material].flat()[materialIndex],id=m.name.replace('マテリアル.','');
 const fallback=m.color.r>m.color.g*2?['red',0xb50914]:m.color.r>.13?['chrome',0x9599a1,.85,.27]:['trim',0x15181e,.32,.39];
 const [name,color,metal=.34,rough=.32,map]=attrs[id]||fallback;
 // Mirrored parts share one mesh. Partition triangles by side and axle before welding.
 const wheel=['016','086','084','085','brakerotor.001','265','031','032','098','001','025'].includes(id);
 const caliper=['015','526','527','525','361','360','413','412','414','415','416','524','522','523','521'].includes(id);
 for(let i=start;i<start+count;i+=3){
 const suffix=(p.getX(i)>0?'L':'R')+(p.getZ(i)>0?'F':'R');
 const parent=wheel?'Wheel_01_'+suffix:caliper?'Caliper'+suffix:'';
 const key=parent+name;
 if(!bins.has(key)) bins.set(key,{parent,name,color,metal,rough,map,P:[],N:[],U:[]});
 const b=bins.get(key);
 for(let j=i;j<i+3;j++){
 b.P.push(p.getX(j),p.getY(j),p.getZ(j));b.N.push(n.getX(j),n.getY(j),n.getZ(j));
 if(map)b.U.push(uv.getX(j),1-uv.getY(j));
 }
 }
 }
});
const nodes={},materials={};
for(const {parent,name,color,metal,rough,map,P,N,U} of bins.values()){
 const mat=materials[name]??=doc.createMaterial(name).setBaseColorFactor([...new T.Color(color).toArray(),1]).setMetallicFactor(metal).setRoughnessFactor(rough);
 if(map)mat.setBaseColorTexture(maps[map]);
 const attr=(a,type='VEC3')=>doc.createAccessor().setType(type).setArray(new Float32Array(a)).setBuffer(buffer);
 const prim=doc.createPrimitive().setMaterial(mat).setAttribute('POSITION',attr(P)).setAttribute('NORMAL',attr(N));
 if(U.length)prim.setAttribute('TEXCOORD_0',attr(U,'VEC2'));
 if(parent&&!nodes[parent])root.addChild(nodes[parent]=doc.createNode(parent));
 const mesh=doc.createMesh(name).addPrimitive(prim);
 (nodes[parent]||root).addChild(doc.createNode(parent+'_'+name).setMesh(mesh));
}
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready]);
await doc.transform(weld());
for(const mesh of doc.getRoot().listMeshes()){
 const body=['CSR2_Coloured','tint','carbon','hood','wing','splitter','trim'].includes(mesh.getName());
 simplifyPrimitive(mesh.listPrimitives()[0],{simplifier:MeshoptSimplifier,ratio:body ? .29 : .1,error:body ? .00065 : .012});
}
await doc.transform(meshopt({encoder:MeshoptEncoder,level:'medium'}));
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const raw=packVehicle(Buffer.from(await io.writeBinary(doc)));
console.log(raw.length,doc.getRoot().listMeshes().length,doc.getRoot().listAccessors().filter(a=>a.getType()==='SCALAR').reduce((n,a)=>n+a.getCount()/3,0));
verifyVehicle(raw);
writeFileSync('server/gtr.rfv',await seal(raw));
