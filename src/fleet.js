import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {surface} from './dynamics.js';
import {fleetCollider} from './footprint.js';
import {models} from './survival.js';
import {prepareFleetModel,packGeometry,compact} from './fleet-geometry.js';
import {alloyFace,coachDetails,lenses} from './fleet-detail.js';
import {appearance,fleetMaps} from './fleet-materials.js';
import {chooseLevel,distanceBatches,distantGeometry} from './fleet-distance.js';
export {prepareFleetModel};

// The same reduction path runs in-process when workers are unavailable.
function reductionQueue(){
  const waiting=new Map();
  let worker,sequence=0;
  function close(){
    worker?.terminate();
    worker=null;
    for(const {reject} of waiting.values())reject(Error('Traffic reduction interrupted'));
    waiting.clear();
  }
  try{
    worker=new Worker(new URL('./fleet-worker.js',import.meta.url),{type:'module'});
    worker.onmessage=({data:{id,error,levels}})=>{
      const job=waiting.get(id);
      waiting.delete(id);
      if(error)job.reject(Error(error));else job.resolve(levels);
    };
    worker.onerror=close;
  }catch{close()}
  async function reduce(parts){
    if(worker)try{
      return await new Promise((resolve,reject)=>{
        const id=sequence++;
        waiting.set(id,{resolve,reject});
        worker.postMessage({id,parts});
      });
    }catch{close()}
    const {reduceFleet}=await import('./fleet-reduce.js');
    return reduceFleet(parts);
  }
  return {reduce,close};
}

export function buildTemplate(parts,levels,type,sport){
  const hubs=[];
  for(const {pivot,geometry} of parts)if(pivot){
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox;
    let hub=hubs.find(v=>v.equals(pivot));
    if(!hub){hub=pivot.clone();hubs.push(hub)}
    hub.width=Math.max(hub.width??0,max.x-min.x);
  }
  const front=hubs.find(v=>v.z<0),rear=hubs.find(v=>v.z>0);
  if(hubs.length!==4||!front||!rear)throw Error('Missing traffic wheel pivots');
  const axles={wheelbase:rear.z-front.z,frontTrack:2*Math.abs(front.x),
    rearTrack:2*Math.abs(rear.x),frontRadius:front.y,rearRadius:rear.y};
  // Fit once to the full structural shell, before adding accessories.
  const collider=fleetCollider(parts,type);
  const details=coachDetails(parts,type,sport);
  const rims=hubs.map(pivot=>({pivot,role:'trim',geometry:alloyFace(pivot,type,sport),option:true}));
  const variants=levels.map((indices,lod)=>{
    const meshes=[];
    for(let i=0;i<parts.length;i++){
      if(!indices[i])continue;
      const part=parts[i];
      meshes.push({...part,geometry:compact(part.geometry,indices[i])});
    }
    if(lod>=2)return distantGeometry(meshes,details,hubs,lod);
    // All fixed trim uses one shader. Bake the optional wheel faces into
    // a shared alternate wheel so they don't add four submissions per car.
    const trim=meshes.find(p=>!p.pivot&&p.role==='trim');
    const pieces=[trim.geometry,details.common];
    if(lod===0)pieces.push(details.near);
    trim.geometry=mergeGeometries(pieces);
    if(details.accent)meshes.push({role:'trim',geometry:details.accent,option:true});
    for(const rim of rims){
      const wheel=meshes.find(p=>p.role==='trim'&&p.pivot?.equals(rim.pivot));
      if(wheel)wheel.alternate=mergeGeometries([wheel.geometry,rim.geometry]);
      else meshes.push(rim);
    }
    return meshes;
  });
  return {variants,hubs,collider,axles};
}

// Three normally traverses hidden subtrees on every render pass. Pose
// updates always restore visibility before rendering or measuring a rig.
class DetailGroup extends T.Group{
  updateMatrixWorld(force){
    if(this.visible)super.updateMatrixWorld(force);
  }
}

function rig(car,parts,lod,env,maps){
  const d=car.userData;
  const group=new DetailGroup(),body=new T.Group(),mounts=new Map(),fade={value:1};
  const look=appearance(d,env,lod,fade,maps);
  group.add(body);
  group.name='Traffic LOD '+lod;
  let triangles=0;
  for(const part of parts){
    const {pivot,role,option}=part;
    const upgraded=d.sport||d.style%2!==0;
    if(option&&!upgraded)continue;
    const geometry=upgraded&&part.alternate?part.alternate:part.geometry;
    triangles+=geometry.index.count/3;
    const material=look.make(part);
    d.finishes.add(material);
    const mesh=new T.Mesh(geometry,material);
    mesh.matrixAutoUpdate=false;
    mesh.receiveShadow=true;
    mesh.castShadow=role==='paint'||role==='mapped'||!!pivot;
    if(pivot){
      const key=pivot.x+','+pivot.z;
      if(!mounts.has(key)){
        const rack=new T.Group(),spin=new T.Group();
        rack.position.copy(pivot);
        group.add(rack);rack.add(spin);
        const contact=(pivot.z<0?0:2)+(pivot.x<0?0:1);
        mounts.set(key,{rack,spin,pivot,contact});
      }
      mounts.get(key).spin.add(mesh);
    }else body.add(mesh);
  }
  car.add(group);
  group.visible=false;
  function pose(alpha,s,weight,shadow){
    fade.value=weight;
    group.visible=true;
    const center=surface(s,d.lane??0);
    const sprung=d.active&&d.body;
    body.rotation.set(sprung?.pitch??0,0,sprung?.roll??0);
    body.position.y=sprung?sprung.heave-center:0;
    for(const {rack,spin,pivot,contact} of mounts.values()){
      const w=d.active&&d.contacts?.[contact];
      rack.position.y=pivot.y+(sprung&&w?w.road-center:0);
      rack.rotation.y=w?-w.angle:0;
      spin.rotation.x=w?T.MathUtils.lerp(w.previousSpin,w.spin,alpha):0;
    }
    if(group.userData.shadow!==shadow){
      group.userData.shadow=shadow;
      group.traverse(o=>{if(o.userData.caster)o.castShadow=shadow});
    }
  }
  group.traverse(o=>{if(o.castShadow)o.userData.caster=true});
  return {group,pose,triangles,weather:look.weather,mounts};
}

function fitCar(car,template,batches,submit,env,maps,id){
  const d=car.userData;
  const {variants,hubs,collider,axles}=template;
  if(d.type===4)d.height=2.73;
  if(d.sport){d.name='Sports car';d.height=1.32}
  d.style??=id*7+d.type;
  d.finish??=[0,1,0,2,1,4,0,2,3,0][d.style%10];
  const color=new T.Color(d.color);
  Object.assign(d,{batches,collider,axles,wetness:{value:0},paintID:new T.Vector4(color.r,color.g,color.b,id),
    lampState:new T.Vector4(0,0,0,0),wheelPose:new T.Vector4(0,0,0,0),tailWidth:(lenses[d.type][0]+lenses[d.type][1])*.5});
  d.fitShadow?.(hubs);
  const near=[0,1].map(i=>rig(car,variants[i],i,env,maps));
  d.lodTriangles=variants.map((variant,i)=>i<2?near[i].triangles:variant.index.count/3);
  d.updateFinish=(wet,cloud,intensity,rotation)=>{
    d.wetness.value=wet;
    for(const r of near)if(r.group.visible)r.weather(wet,cloud);
    if(!near[0].group.visible&&!near[1].group.visible)return;
    for(const m of d.finishes){
      m.envMapIntensity=intensity;
      m.envMapRotation.y=rotation;
    }
  };
  let previous=-1,blend=1,last=Infinity,poseAlpha=1,station=0;
  d.lod=-1;
  d.updateModel=(ahead,alpha=1,s=0,dt=0)=>{
    const visible=batches.measure(car);
    for(const r of near)r.group.visible=false;
    if(!visible&&d.distance>34){
      d.lod=-1;previous=-1;blend=1;
      return;
    }
    const cut=Math.abs(last-ahead)>30||dt>=1||d.forceLod>=0;
    last=ahead;
    poseAlpha=alpha;station=s;
    const level=d.forceLod>=0?d.forceLod:chooseLevel(d.pixels,cut?-1:d.lod);
    if(cut||level!==d.lod){
      previous=cut?-1:d.lod;
      blend=previous<0?1:0;
      d.lod=level;
    }
    blend=Math.min(1,blend+dt/.16);
    if(d.active&&d.contacts){
      const [fl,fr,rl]=d.contacts;
      d.wheelPose.set(T.MathUtils.lerp(fl.previousSpin,fl.spin,alpha)%(Math.PI*2),
        T.MathUtils.lerp(rl.previousSpin,rl.spin,alpha)%(Math.PI*2),-fl.angle,-fr.angle);
    }else d.wheelPose.set(0,0,0,0);
    function show(index,weight){
      if(index<2)near[index].pose(alpha,s,weight,d.distance<36&&Math.abs(weight)>=.5);
      else if(visible)submit[index](car,weight);
    }
    show(level,blend);
    if(blend<1)show(previous,blend-1);
    d.triangles=d.lodTriangles[level]+(blend<1?d.lodTriangles[previous]:0);
    d.transition=blend;
  };
  let hidden=false;
  d.reflectionPass=enabled=>{
    if(enabled&&near[0].group.visible&&blend===1){
      near[0].group.visible=false;
      near[1].pose(poseAlpha,station,1,false);
      hidden=true;
    }else if(!enabled&&hidden){
      near[1].group.visible=false;near[0].group.visible=true;hidden=false;
    }
  };
}

export async function loadFleet(cars,renderer,vehicle,tier,scene){
  const textures=new KTX2Loader().setTranscoderPath('/traffic/').setWorkerLimit(2).detectSupport(renderer);
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(textures);
  const queue=reductionQueue(),maps=fleetMaps(renderer);
  const ready=vehicle.ready.then(rig=>distanceBatches(scene,maps,rig?.environment??null));
  try{
    await Promise.all(models.map(async([name],type)=>{
      const group=cars.filter(c=>c.userData.type===type);
      if(!group.length)return;
      let gltf;
      try{
        gltf=await loader.loadAsync('/traffic/'+type+'-0.glb');
      }catch(error){
        console.warn('Retrying traffic with secondary asset for '+name,error);
        gltf=await loader.loadAsync('/traffic/'+type+'-2.glb');
      }
      for(const sport of new Set(group.map(car=>!!car.userData.sport))){
        const family=group.filter(c=>!!c.userData.sport===sport);
        const parts=prepareFleetModel(gltf.scene,type,true,sport);
        const levels=await queue.reduce(packGeometry(parts));
        const template=buildTemplate(parts,levels,type,sport);
        const batches=await ready;
        const submit=template.variants.map((g,i)=>i<2?null:batches.register(g,family.length));
        const env=(await vehicle.ready)?.environment??null;
        for(const car of family)fitCar(car,template,batches,submit,env,maps,cars.indexOf(car));
      }
    }));
    return await ready;
  }finally{textures.dispose();queue.close()}
}
