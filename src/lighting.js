import {updateLights} from './daylight.js';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function lighting(scene, renderer) {
  // Skip the normalization, attenuation and cone calculations for unlit
  // lamp slots, without compiling a different program at dawn or dusk.
  const pars=T.ShaderChunk.lights_pars_begin;
  if(!pars.includes('inactive lamp')){
    T.ShaderChunk.lights_pars_begin=pars.replace(
      /vec3 lVector = (pointLight|spotLight)\.position - geometryPosition;/g,
      `// inactive lamp
      if(all(equal($1.color,vec3(0.)))){
        light.direction=vec3(0.); light.color=vec3(0.); light.visible=false;
        return;
      }
      $&`);
  }
  // Keep the same light slots throughout the day so dawn, tunnels and
  // street lamps do not trigger shader recompiles. Zero radiance adds
  // nothing to either the Lambert or physical direct-light integral.
  const chunk=T.ShaderChunk.lights_fragment_begin;
  if(!chunk.includes('if ( any( notEqual( directLight.color')){
    T.ShaderChunk.lights_fragment_begin=chunk.replaceAll('RE_Direct( directLight,',
      'if ( any( notEqual( directLight.color, vec3( 0.0 ) ) ) ) RE_Direct( directLight,');
  }
  // Rotate the same five PCF taps as a group. One sine/cosine pair per
  // pixel instead of evaluating a separate angle at every sample.
  const disk=T.ShaderChunk.shadowmap_pars_fragment;
  if(disk.includes('vogelDiskSample( 4, 5, phi )')){
    T.ShaderChunk.shadowmap_pars_fragment=disk.replace(
      'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;',
      'float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;\n vec2 rot=vec2(cos(phi),sin(phi)); mat2 spin=mat2(rot,-rot.y,rot.x);'
    ).replace(/vogelDiskSample\( (\d), 5, phi \)/g,(_,i)=>{
      const r=Math.sqrt((Number(i)+.5)/5),a=i*2.399963229728653;
      return 'spin*vec2('+(r*Math.cos(a)).toFixed(10)+','+(r*Math.sin(a)).toFixed(10)+')';
    });
  }
  const sky = new T.HemisphereLight(0xd8ebff,0x887969);
  const sun = new T.DirectionalLight();
  const moon=new T.DirectionalLight(0x95bbff,0);
  scene.add(sky,sun,moon);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  sun.position.set(-32,44,-30);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.radius=2;
  Object.assign(sun.shadow.camera,{left:-30,right:30,top:30,bottom:-30,near:.5,far:150});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.021;
  sun.shadow.bias=-.00012;
  const lights={sun,moon,ambient:sky};
  lights.update=(uniforms,day,tunnel)=>updateLights(lights,uniforms,day,tunnel,renderer);
  return lights;
}

// Prefilter once. Share the HDR with the scene while keeping the sky procedural.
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
  const flecks=new Uint8Array(128*128*4);
  for(let i=0;i<flecks.length;i+=4){
    const grain=Math.sin(i*465.72)*453.5%1;
    flecks.set([241+grain*13,233+grain*18,255,255],i);
  }
  const coat=new T.DataTexture(flecks,128,128);
  coat.repeat.set(18,18);coat.wrapS=coat.wrapT=T.RepeatWrapping;
  coat.generateMipmaps=true;coat.minFilter=T.LinearMipmapLinearFilter;coat.needsUpdate=true;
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
      Object.assign(m,{clearcoatMap:coat,clearcoatRoughnessMap:coat,clearcoat:1,clearcoatRoughness:.115,metalness:.58,
        roughness:m.name==='CSR2_Carbon1' ? .62 : .29,sheen:0});
      if (m.name==='CSR2_Carbon1') roughnessRange(m,.265,.54);
    }
    materials.set(original,m);
    m.envMap = environment;
    if (m.name.endsWith('_Tire')) {
      // Retain the shared wheel atlas and use its relief at a subtle scale.
      Object.assign(m,{metalness:0,roughness:.96,bumpMap:m.normalMap?m.bumpMap:m.map,bumpScale:.0018});
      m.specularIntensity=.32;
      roughnessRange(m,.64,.96);
    }
    if (m.name.endsWith('_Rim')) Object.assign(m,{metalness:.8,roughness:.245});
    if (m.name.endsWith('_Rotor')) {
      m.metalness=.79;
      roughnessRange(m,.31,.66);
    }
    if (m.name==='CSR2_Calliper_Color') {
      m.color.set(0xb61912);
      Object.assign(m,{metalness:.36,roughness:.32});
    }
    if (m.name==='Window') Object.assign(m,{transparent:true,opacity:.49,metalness:.08,roughness:.075,depthWrite:false});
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
