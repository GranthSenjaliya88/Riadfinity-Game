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

// The baked palette stores surface types in UV.x. Keep body, glass,
// brightwork and independently switchable lamps in one draw.
export function finishVehicle(paint,lamp,tail){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.63,metalness:.09});
  material.onBeforeCompile=shader=>{
    shader.uniforms.enamel={value:new T.Color(paint)};
    shader.uniforms.headlamp={get value(){return lamp.emissiveIntensity}};
    shader.uniforms.stoplamp={get value(){return tail.emissiveIntensity}};
    shader.vertexShader='flat varying float surfaceId;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      surfaceId=uv.x;
    `);
    shader.fragmentShader='flat varying float surfaceId; uniform vec3 enamel; uniform float headlamp,stoplamp;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        if(surfaceId==1.)diffuseColor.rgb*=enamel;
        if(surfaceId==3.)totalEmissiveRadiance+=vec3(1.,.89,.72)*headlamp;
        if(surfaceId==4.)totalEmissiveRadiance+=vec3(1.,.038,.009)*stoplamp;
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        if(surfaceId>.5)roughnessFactor=surfaceId==1.?.24:surfaceId==5.?.33:.115;
      `).replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        if(surfaceId>.5)metalnessFactor=surfaceId==1.?.39:surfaceId==5.?.81:.54;
      `);
  };
  return material;
}
