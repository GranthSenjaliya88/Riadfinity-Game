import {updateLights} from './daylight.js';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function lighting(scene, renderer) {
  const sky = new T.HemisphereLight(0xd8ebff,0x887969);
  const sun = new T.DirectionalLight();
  const moon=new T.DirectionalLight(0x95bbff,0);
  scene.add(sky,sun,moon);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  sun.position.set(-32,44,-30);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-39,right:39,top:39,bottom:-39,near:.5,far:150});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.045;
  sun.shadow.bias=-.00025;
  const lights={sun,moon,ambient:sky};
  lights.update=(uniforms,day,tunnel)=>updateLights(lights,uniforms,day,tunnel,renderer);
  return lights;
}

// Prefilter once. Keep the HDR off the background and the traffic materials.
export async function reflections(renderer) {
  const generator = new T.PMREMGenerator(renderer);
  let source;
  try {
    source = await new HDRLoader().loadAsync('/industrial_sunset_02_1k.hdr');
    return generator.fromEquirectangular(source).texture;
  } catch (error) {
    console.warn('Using studio reflections',error);
    const studio = new RoomEnvironment();
    try { return generator.fromScene(studio,.04).texture }
    finally { studio.dispose() }
  } finally {
    source?.dispose();
    generator.dispose();
  }
}

// The exported green channels are very dark. Keep their local detail while
// setting a material-specific lower bound on the base layer's roughness.
function roughnessRange(material, low, high) {
  material.roughness = high;
  if (!material.roughnessMap) return;
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = mix(${low}, roughness, texelRoughness.g);`
    );
  };
  material.customProgramCacheKey = () => 'roadfinity-roughness-' + low;
}

export function finishCar(chassis, environment) {
  const materials = new Map();
  chassis.traverse(mesh=>{
    if (!mesh.isMesh) return;
    let m = mesh.material;
    if (materials.has(m)) {
      mesh.material = materials.get(m);
      return;
    }
    const original = m;
    if (/^CSR2_(Carbon1|Coloured|CarPaint)$/.test(m.name)) {
      if (!m.isMeshPhysicalMaterial) {
        m = new T.MeshPhysicalMaterial();
        const physicalDefines = m.defines;
        T.MeshStandardMaterial.prototype.copy.call(m,original);
        m.defines = physicalDefines;
        mesh.material = m;
      }
      m.specularColor.set(0xffffff);
      Object.assign(m,{clearcoat:.92,clearcoatRoughness:.14,metalness:.48,
        roughness:m.name==='CSR2_Carbon1' ? .62 : .29,sheen:0});
      if (m.name==='CSR2_Carbon1') roughnessRange(m,.23,.62);
    }
    materials.set(original,m);
    m.envMap = environment;
    if (m.name.endsWith('_Tire')) {
      // Retain the shared wheel atlas and use its relief at a subtle scale.
      Object.assign(m,{metalness:0,roughness:.96,bumpMap:m.normalMap?m.bumpMap:m.map,bumpScale:.00045});
      m.specularIntensity=.32;
      roughnessRange(m,.64,.96);
    }
    if (m.name.endsWith('_Rim')) Object.assign(m,{metalness:.88,roughness:.29});
    if (m.name.endsWith('_Rotor')) {
      m.metalness=.79;
      roughnessRange(m,.31,.66);
    }
    if (m.name==='CSR2_Calliper_Color') {
      m.color.set(0xb61912);
      Object.assign(m,{metalness:.36,roughness:.32});
    }
    if (m.name==='Window') Object.assign(m,{transparent:true,opacity:.59,roughness:.12,depthWrite:false});
    if (/^Glass(Clear|Red)$/.test(m.name)) {
      Object.assign(m,{transparent:true,opacity:.18,roughness:.13,depthWrite:false});
      if (m.name==='GlassRed') m.color.set(0x990005);
    }
  });
  const paint = new Map();
  for (const m of materials.values()) {
    if (/^CSR2_(Carbon1|Coloured)$/.test(m.name)) paint.set(m,m.color.clone());
  }
  function setPaint(hex) {
    for (const [m,base] of paint) {
      if (/^#[0-9a-f]{6}$/i.test(hex)) {
        m.color.set(hex);
        if (m.map) m.color.multiplyScalar(4);
      } else m.color.copy(base);
    }
  }
  function setNight(night) {
    for (const m of materials.values()) {
      m.envMapIntensity = night ? .22 : .85;
      if (m.name==='headlight' || m.name==='Park light') m.emissiveIntensity=night?3:1.35;
    }
  }
  setNight(false);
  return {setNight,setPaint};
}
