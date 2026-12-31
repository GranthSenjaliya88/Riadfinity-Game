import {coachwork} from './coachwork.mjs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {pathToFileURL} from 'node:url';
import {models} from '../src/survival.js';
import fs from 'node:fs';
const dir=(process.argv[2]||process.env.TEMP+'/RoadfinityArt')+'/';
const read=name=>fs.readFileSync(dir+name);
const output=new T.Group();
async function source(id){
 const data=read(id+'.glb'),l=data.readUInt32LE(12),j=JSON.parse(data.toString('utf8',20,20+l));
 j.materials=j.materials.map(()=>({}));delete j.images;delete j.textures;
 data.fill(32,20,20+l);data.write(JSON.stringify(j),20);
 const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
 scene.updateMatrixWorld(true);
 const colors={},geos=[];
 scene.traverse(o=>{
  if(!o.isMesh)return;
  const g=o.geometry.clone().applyMatrix4(o.matrixWorld);
  const {position:p,uv}=g.attributes;
  const shades=[];
  for(let i=0;i<p.count;i++){
   const value=Math.floor(uv.getX(i)*8)+8*Math.floor(uv.getY(i)*4);
   const v=new T.Vector3().fromBufferAttribute(p,i);
   (colors[value]??=new T.Box3()).expandByPoint(v);
   shades.push(value);
  }
  geos.push({g,shades,name:o.name});
 });
 const box=new T.Box3().setFromObject(scene),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
 if(process.argv.includes('--inspect')){
  const fmt=v=>v.toArray().map(x=>x.toFixed(2)).join(',');
  console.log(id,fmt(size),fmt(center),Object.entries(colors).map(([hex,b])=>hex+' '+fmt(b.getCenter(new T.Vector3()))+' / '+fmt(b.getSize(new T.Vector3()))).join('\n'));
  if(id==='1-sedan')console.log(scene.children.map(o=>[o.name,fmt(o.position)]));
 }
 return {geos,size,center,box};
}
if(process.argv.includes('--inspect')){
 for(const id of process.argv.slice(4))await source(id);
 process.exit();
}

// Use the palette cell to classify surfaces. UV.x stores the shader's
// material class, leaving a single draw per vehicle or instanced prop.
const plain=new T.MeshStandardMaterial();
function save(name,g){
 for(const [key,a] of Object.entries(g.attributes)){
  if(!a.array.every(Number.isFinite))throw Error('Invalid '+key+' in '+name);
 }
 const mesh=new T.Mesh(g,plain);mesh.name=name;output.add(mesh);
 console.log(name,(g.index?.count||g.attributes.position.count)/3);
}
function colorize(g,fn){
 const rgb=[],tags=[];
 for(let i=0;i<g.attributes.position.count;i++){
  const [hex,role=0]=fn(i);
  rgb.push(...new T.Color(hex).toArray());tags.push(role,0);
 }
 for(const a of Object.keys(g.attributes))if(!['position','normal'].includes(a))g.deleteAttribute(a);
 g.setAttribute('color',new T.Uint8BufferAttribute(rgb.map(v=>Math.round(v*255)),3,true));
 g.setAttribute('uv',new T.Float32BufferAttribute(tags,2));
 return g.index?g.toNonIndexed():g;
}
const fleet=['hatchback-sports','sedan','suv','van','delivery','van'];
for(const [index,id] of fleet.entries()){
 const {geos,center,size,box}=await source('1-'+id);
 const [,w,l,h]=models[index],big=index>3;
 const radius=big?.49:index>1?.38:.327;
 const parts=[],axles=[];
 for(const {g,shades,name} of geos){
  if(index!==4&&!name.includes('wheel'))continue;
  g.translate(-center.x,-box.min.y,-center.z).rotateY(Math.PI).scale(w/size.x,h/size.y,l/size.z);
  if(name.includes('wheel')){
   g.computeBoundingBox();
   const c=g.boundingBox.getCenter(new T.Vector3()),span=g.boundingBox.getSize(new T.Vector3());
   const z=index===4?c.z:Math.sign(c.z)*l*[.31,.298,.31,.31,0,.317][index];
   if(!axles.includes(z))axles.push(z);
   const width=big?.32:.223;
   g.translate(-c.x,-c.y,-c.z).scale(width/span.x,2*radius/span.y,2*radius/span.z)
    .translate(Math.sign(c.x)*(w/2-width/2-.008),radius,z);
  }
  const section=colorize(g,i=>{
   const p=shades[i];
   if(p===24)return [0x1f3340,2];
   if(p===25)return [0xf1f3ee,3];
   if(p===26)return [0xc30c05,4];
   if(p===18||p===19)return [p===18?0x17191a:0x272a2c];
   if(p===21||p===22)return [p===21?0x96999c:0x62686b,5];
   if(index===4&&p===11)return [0xc6c7c1];
   return [0xffffff,1];
  });
  parts.push(section);
  if(index===4&&name.includes('wheel-back'))parts.push(section.clone().translate(0,0,1.08));
 }
 if(index!==4){
  coachwork(index,w,l,h,radius,axles,(g,mat)=>parts.push(colorize(g,()=>mat)));
  save('vehicle'+index,mergeVertices(mergeGeometries(parts)));
  continue;
 }
 function detail(x,y,z,width,height,length,tint,role=0){
  parts.push(colorize(new T.BoxGeometry(width,height,length).translate(x,y,z),()=>[tint,role]));
 }
 // Truck plates, doors, hinges and centre stop lamp.
 for(const side of [-1,1]){
  detail(0,h*.31,side*l/2,.51,.136,.025,0xd7d7c9);
  for(let k=0;k<6;k++)detail((k-2.5)*.06,h*.31,side*(l/2+.016),.035,.062,.008,0x21242a);
  detail(.43*side,2,l/2,.035,2.45,.06,0x848988,5);
   for(let j=0;j<6;j++)detail(.95*side,.82+j*.42,l/2,.16,.055,.055,0x6a7177,5);

 }
 detail(0,h*.51,l/2,.29,.027,.022,0xbf1206,4);
 save('vehicle'+index,mergeVertices(mergeGeometries(parts)));
}
const kits={
 '2':['building-skyscraper-a','building-skyscraper-c','building-skyscraper-d','building-e','building-j','building-skyscraper-e'],
 '3':['light-curved','electricity-pole-single','dumpster','road-sign-warning','sign-highway-detailed','construction-cone','construction-barrier'],
 '4':['building-a','water-tower']
};
const swatches={
 2:{8:0x73483e,9:0x374951,13:0x9ab2c0,16:0xc9c5bd,17:0x938d84,19:0x515a63},
 3:{9:0x145541,10:0x1b695a,11:0xee500a,19:0x555b60,20:0xe5e4d6,25:0x292c2f,21:0x78644b,26:0x30383a,29:0xe9ac16},
 4:{13:0x486276,20:0x787d80,21:0xb8aa96,22:0x965746,23:0x554538,28:0x597685}
};
for(const [kit,list] of Object.entries(kits))for(const id of list){
 const {geos,center,size,box}=await source(kit+'-'+id);
 const parts=geos.map(({g,shades})=>{
  g.translate(-center.x,-box.min.y,-center.z).scale(1/size.x,1/size.y,1/size.z);
  return colorize(g,i=>[swatches[kit][shades[i]]??0x898985,kit==='2'&&shades[i]===13?2:0]);
 });
 save(id,mergeVertices(mergeGeometries(parts)));
}

// Prepare the MIT-licensed EZ-Tree generator for offline use under Node.
for(const name of ['tree','options','branch','trellis','rng','enums']){
 const source=read('5-'+name+'.js').toString().replace("import { loadPreset } from './presets/index';",'')
   .replace(/from '\.\/(\w+)'/g,"from './$1.mjs'").replace("from 'three'","from '"+import.meta.resolve('three')+"'");
 fs.writeFileSync(dir+name+'.mjs',source);
}
const {Tree}=await import(pathToFileURL(dir+'tree.mjs'));
for(const species of ['pine','oak']){
 const pine=species==='pine',o=JSON.parse(read('5-'+species+'_small.json'));
 Object.assign(o.branch,{levels:pine?1:2,children:pine?{0:38}:{0:6,1:4},sections:{0:8,1:3,2:2},segments:{0:6,1:3,2:3}});
 Object.assign(o.leaves,{billboard:'single',count:pine?7:10,size:pine?3.2:4.65});
 const tree=new Tree();tree.loadFromJson(o);
 const bounds=new T.Box3().setFromObject(tree),dim=bounds.getSize(new T.Vector3());
 for(const [part,mesh] of [['Bark',tree.branchesMesh],['Leaves',tree.leavesMesh]]){
  const g=mesh.geometry;
  g.scale(1/dim.x,1/dim.y,1/dim.z);
  save(species+part,g);
 }
}
globalThis.FileReader=class {
 readAsArrayBuffer(blob){blob.arrayBuffer().then(data=>{this.result=data;this.onloadend?.()})}
};
const glb=await new GLTFExporter().parseAsync(output,{binary:true});
fs.writeFileSync('public/scenery/roadside.glb',new Uint8Array(glb));
console.log(glb.byteLength,'bytes');

