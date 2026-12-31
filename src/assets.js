import * as T from 'three';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const meshes=new Map();
export async function loadScenery(){
  const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/scenery/roadside.glb');
  scene.traverse(node=>{
    if(node.isMesh)meshes.set(node.name,node.geometry);
  });
}
export function model(name){
  const geometry=meshes.get(name);
  if(!geometry)throw Error('Missing scenery mesh '+name);
  return geometry;
}

export function woodland(){
  const loader=new T.TextureLoader();
  function texture(file){
    const map=loader.load('/scenery/'+file);
    map.colorSpace=T.SRGBColorSpace;
    return map;
  }
  const map=texture('bark.jpg');
  map.wrapS=map.wrapT=T.RepeatWrapping;
  const leaves=name=>new T.MeshLambertMaterial({
    map:texture(name+'.png'),alphaTest:.4,side:T.DoubleSide
  });
  return {pine:leaves('pine'),oak:leaves('oak'),bark:new T.MeshLambertMaterial({map})};
}
