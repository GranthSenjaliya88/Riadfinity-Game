import {surface} from './dynamics.js';
import {fleetCollider} from './footprint.js';
import {contour,personalize} from './coachwork.js';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {models} from './survival.js';

// Decode the quantized vertex streams once. Fold the GLB hierarchy into
// shared batches, preserving the wheel pivots and textured body surfaces.
export function prepareFleetModel(root,type,near){
  root.rotation.y=Math.PI;
  root.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(root,true);
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
  const [,width,length,height]=models[type];
  const scale=new T.Vector3((type===7?width:width+.23)/size.x,(type===4?2.73:height)/size.y,length/size.z);
  const transform=new T.Matrix4().makeScale(...scale.toArray()).multiply(
    new T.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z));
  const groups=new Map();
  root.traverse(node=>{
    if(!node.isMesh)return;
    const m=node.material, name=m.name;
    let hub=node;
    while(hub&&!/^wheel_[A-Z]+$/.test(hub.name))hub=hub.parent;
    const paint=/^paint(_body)?(\.001)?$/.test(name);
    const role=paint?'paint':name==='glass'?'glass':m.map?'mapped':'trim';
    const moving=near&&hub;
    const key=(moving?hub.name:'')+role+(role==='mapped'?name:paint&&m.aoMap?'ao':'');
    if(!groups.has(key)){
      const pivot=moving?hub.getWorldPosition(new T.Vector3()).applyMatrix4(transform):null;
      groups.set(key,{pivot,role,source:m,parts:[]});
    }
    const {pivot,parts}=groups.get(key);
    const matrix=transform.clone().multiply(node.matrixWorld);
    if(pivot)matrix.setPosition(new T.Vector3().setFromMatrixPosition(matrix).sub(pivot));
    const g=new T.BufferGeometry(),src=node.geometry;
    const vertexCount=src.attributes.position.count;
    for(const [attr,count] of [['position',3],['normal',3],['uv',2]]){
      const input=src.attributes[attr],data=new Float32Array(vertexCount*count);
      if(input)for(let i=0;i<vertexCount;i++){
        data[i*count]=input.getX(i);data[i*count+1]=input.getY(i);
        if(count===3)data[i*count+2]=input.getZ(i);
      }
      g.setAttribute(attr,new T.BufferAttribute(data,count));
    }
    g.setIndex(src.index?src.index.clone():Array.from({length:vertexCount},(_,i)=>i));
    g.applyMatrix4(matrix);
    // Nonuniform body fitting must not make a spinning tire elliptical.
    if(hub)g.scale(1,1,scale.y/scale.z);
    else contour(g,type,length,height);
    if(matrix.determinant()<0){
      const a=g.index.array;
      for(let i=0;i<a.length;i+=3)[a[i],a[i+2]]=[a[i+2],a[i]];
    }
    if(role==='trim'){
      const rgb=new Float32Array(3*vertexCount),finish=new Float32Array(3*vertexCount);
      const light=name==='roof_sign'?4:/^light_rear|^red$/.test(name)?2:
        /^light_front|^projector$|^lamp$/.test(name)?1:
        /^lamp_red|^lens_red/.test(name)?3:0;
      for(let i=0;i<vertexCount;i++){
        m.color.toArray(rgb,3*i);
        finish[3*i]=m.roughness;finish[3*i+1]=m.metalness;finish[3*i+2]=light;
      }
      g.setAttribute('color',new T.BufferAttribute(rgb,3));
      g.setAttribute('finish',new T.BufferAttribute(finish,3));
    }
    parts.push(g);
  });
  return [...groups.values()].map(({pivot,role,source,parts})=>({
    pivot,role,source,geometry:mergeGeometries(parts)
  }));
}

function trimMaterial(lamp,tail){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.frontPower={get value(){return lamp.emissiveIntensity}};
    shader.uniforms.rearPower={get value(){return tail.emissiveIntensity}};
    shader.vertexShader='attribute vec3 finish; flat varying vec3 surface;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nsurface=finish;');
    shader.fragmentShader='flat varying vec3 surface; uniform float frontPower,rearPower;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=max(.08,surface.x);')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=surface.y;')
      .replace('#include <emissivemap_fragment>',`
        if(surface.z==4.)totalEmissiveRadiance=vec3(.43,.29,.09)*frontPower;
        if(surface.z==3.)totalEmissiveRadiance=vec3(.064,.001,.0003)*rearPower;
        if(surface.z==2.)totalEmissiveRadiance=vec3(1.,.019,.006)*rearPower;
        if(surface.z==1.)totalEmissiveRadiance=vec3(1.,.93,.82)*frontPower;
      `);
  };
  return mat;
}

function fitCar(car,levels,environment,id){
  const data=car.userData;
  if(data.type===4)data.height=2.73;
  const trim=trimMaterial(data.lamp,data.tail);
  const glass=new T.MeshStandardMaterial({
    color:0x26343e,roughness:.097,metalness:.42,transparent:true,opacity:.68,depthWrite:false
  });
  const materials=new Set([glass,trim]);
  const rigs=new Map();
  const variants=levels.map((parts,index)=>{
    const distant=!data.simpleModel&&index===levels.length-1;
    const group=new T.Group(),body=new T.Group(),wheels=new Map();
    group.add(body);
    rigs.set(group,{body,wheels});
    for(const {role,source,pivot,geometry} of parts){
      let material=trim;
      if(role==='glass')material=glass;
      if(role==='mapped')material=source.clone();
      if(role==='paint'){
        material=new T.MeshPhysicalMaterial({
          color:data.color,metalness:.55,roughness:.21,clearcoat:distant?0:.88,
          clearcoatRoughness:.12,aoMap:source.aoMap,side:T.DoubleSide
        });
      }
      if(!distant&&role==='paint'){
        material.userData.localReflection=true;
        data.reflect?.(material);
      }
      materials.add(material);
      const mesh=new T.Mesh(geometry,material);
      mesh.castShadow=role==='paint'||role==='mapped'||!!pivot||distant&&role==='trim';
      mesh.receiveShadow=true;
      if(pivot){
        const key=[pivot.x,pivot.z].join(',');
        if(!wheels.has(key)){
          const mount=new T.Group(),rack=new T.Group(),spin=new T.Group();
          mount.position.copy(pivot);
          group.add(mount);mount.add(rack);rack.add(spin);
          wheels.set(key,{mount,rack,spin,pivot});
        }
        wheels.get(key).spin.add(mesh);
      }else body.add(mesh);
    }
    return group;
  });
  // Upgrade a Low fleet in place, keeping every simulated vehicle and its far mesh.
  if(data.simpleModel){
    for(const old of data.lowVariants){
      if(old!==data.simpleModel)car.remove(old);
    }
    variants.push(data.simpleModel);
    for(const mat of data.finishes)materials.add(mat);
  }else{
    const fallback=car.children[0];
    car.remove(fallback);fallback.material.dispose();
  }
  const detail=variants[0],simple=variants.at(-1);
  data.simpleModel=simple;
  data.lowVariants=variants;
  for(const {wheels} of rigs.values()){
    const hubs=[...wheels.values()];
    const front=hubs.find(w=>w.pivot.z<0),rear=hubs.find(w=>w.pivot.z>0);
    if(front&&rear)data.axles??={
      wheelbase:rear.pivot.z-front.pivot.z,frontTrack:2*Math.abs(front.pivot.x),
      rearTrack:2*Math.abs(rear.pivot.x),frontRadius:front.pivot.y,rearRadius:rear.pivot.y
    };
  }
  glass.userData.localReflection=true;
  for(const group of variants)if(group!==simple)personalize(rigs.get(group).body,data,id,environment);
  data.reflect?.(glass);
  for(const mat of materials)mat.envMap=environment;
  for(const group of variants)if(!group.parent)car.add(group);
  let active;
  function display(level){
    for(const variant of variants)variant.visible=variant===level;
  }
  data.updateModel=(distance,alpha=1,s=0)=>{
    const tier=data.meshTier;
    const range=Math.abs(distance);
    // Keep the displayed mesh and its footprint together through a pass.
    if(data.pendingDetail&&range>=12){
      data.pendingDetail();
      return data.updateModel(distance,alpha,s);
    }
    const close=range<[12,22,29,35][tier]+(active&&active!==simple?3:0);
    const medium=variants.length===3&&range>[6,8,10,12][tier]+(active===detail?1:0);
    active=close?(medium?variants[1]:detail):simple;
    display(active);
    if(close&&!data.body){
      // Recycled drivers have no suspension sample yet. Do not reuse the
      // last occupant's turn, pitch or wheel pose on the next spawn.
      const {body,wheels}=rigs.get(active);
      body.rotation.set(0,0,0);
      body.position.y=0;
      for(const {mount,rack,spin,pivot} of wheels.values()){
        mount.position.copy(pivot);
        rack.rotation.y=spin.rotation.x=0;
      }
    }else if(close&&data.active){
      const {body,wheels}=rigs.get(active);
      const center=surface(s,data.lane);
      body.rotation.x=data.body.pitch;
      body.rotation.z=data.body.roll;
      body.position.y=data.body.heave-center;
      for(const {mount,rack,spin,pivot} of wheels.values()){
        const index=(pivot.z<0?0:2)+(pivot.x<0?0:1);
        const w=data.contacts[index];
        mount.position.y=pivot.y+w.road-center;
        rack.rotation.y=-w.angle;
        spin.rotation.x=T.MathUtils.lerp(w.previousSpin,w.spin,alpha);
      }
    }
  };
  // A reflection only covers a few pixels and never needs the full interior.
  data.reflectionPass=enabled=>display(enabled?simple:active);
  data.updateModel(data.ahead??0,0);
  data.finishes=materials;
}

export async function loadFleet(cars,renderer,vehicle,tier){
  const textures=new KTX2Loader().setTranscoderPath('/traffic/').setWorkerLimit(2).detectSupport(renderer);
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(textures);
  try{
    await Promise.all(models.map(async(_,type)=>{
      try{
        const upgrade=cars.some(car=>car.userData.type===type&&car.userData.simpleModel);
        const lods=tier===0?[2]:type===1?[0,1]:[0];
        if(tier&&!upgrade)lods.push(2);
        const levels=await Promise.all(lods.map(async lod=>{
          const gltf=await loader.loadAsync('/traffic/'+type+'-'+lod+'.glb');
          const parts=prepareFleetModel(gltf.scene,type,lod!==2);
          if(!tier)return [prepareFleetModel(gltf.scene,type,true),parts];
          return parts;
        }));
        const rig=await vehicle.ready;
        const variants=tier?levels:levels[0];
        // Share only immutable geometry. LOD changes never resize a moving collider.
        const collider=fleetCollider(variants[0],type);
        for(const [id,car] of cars.entries())if(car.userData.type===type){
          const data=car.userData;
          const install=()=>{
            data.pendingDetail=null;
            fitCar(car,variants,rig?.environment??null,id);
            data.collider=collider;
          };
          if(upgrade&&data.active&&Math.abs(data.ahead)<12)data.pendingDetail=install;
          else install();
        }
      }catch(error){
        console.warn('Using fallback traffic for '+models[type][0],error);
      }
    }));
  }finally{textures.dispose()}
}
